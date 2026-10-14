import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { In, IsNull, Repository } from 'typeorm';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'crypto';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  API_SCOPES,
  ApiScope,
  ClubApiKey,
  ClubWebhook,
  WEBHOOK_EVENTS,
  WebhookDelivery,
  WebhookEventType,
} from './entities/integrations.entities';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { validateBeforeFetch } from '../common/utils/validate-url';
import { InboxService } from '../inbox/inbox.service';

export const WEBHOOK_QUEUE = 'webhooks';
/** A hook pauses itself after this many deliveries in a row fail for good. */
const MAX_FAILURES = 20;
const KEY_PREFIX_LENGTH = 12;

export interface WebhookJob {
  webhook_id: string;
  delivery_id: string;
  type: WebhookEventType;
  data: unknown;
  occurred_at: string;
}

export type ApiKeyPrincipal = {
  key_id: string;
  club_id: string;
  scopes: ApiScope[];
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** The signature receivers check: HMAC-SHA256 of "<timestamp>.<body>" with the hook's secret. */
export function signWebhook(
  secret: string,
  timestamp: number,
  body: string,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex');
}

/**
 * Club API keys and webhooks: how a club's own website, bot or dashboard
 * reads Mesh and hears about what happens. Leads manage both.
 */
@Injectable()
export class IntegrationsService {
  constructor(
    @InjectRepository(ClubApiKey)
    private readonly keyRepo: Repository<ClubApiKey>,
    @InjectRepository(ClubWebhook)
    private readonly hookRepo: Repository<ClubWebhook>,
    @InjectRepository(WebhookDelivery)
    private readonly deliveryRepo: Repository<WebhookDelivery>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    @InjectQueue(WEBHOOK_QUEUE) private readonly queue: Queue<WebhookJob>,
    private readonly inbox: InboxService,
    @InjectPinoLogger(IntegrationsService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── API keys ─────────────────────────────────────────────────────────────

  async listKeys(clubId: string, userId: string) {
    await this.assertLead(clubId, userId);
    const keys = await this.keyRepo.find({
      where: { club_id: clubId },
      order: { created_at: 'DESC' },
    });
    return keys.map(({ key_hash: _hash, ...k }) => k);
  }

  /** The full key is returned only here, once. */
  async createKey(
    clubId: string,
    name: string,
    scopes: string[],
    userId: string,
  ) {
    await this.assertLead(clubId, userId);
    const bad = scopes.filter(
      (s) => !(API_SCOPES as readonly string[]).includes(s),
    );
    if (bad.length)
      throw new BadRequestException(`Unknown scope: ${bad.join(', ')}`);
    const key = `msh_${randomBytes(24).toString('base64url')}`;
    const saved = await this.keyRepo.save(
      this.keyRepo.create({
        club_id: clubId,
        name: name.trim(),
        prefix: key.slice(0, KEY_PREFIX_LENGTH),
        key_hash: sha256(key),
        scopes: [...new Set(scopes)] as ApiScope[],
        created_by: userId,
      }),
    );
    const { key_hash: _hash, ...rest } = saved;
    return { ...rest, key };
  }

  async revokeKey(keyId: string, userId: string) {
    const key = await this.keyRepo.findOne({ where: { id: keyId } });
    if (!key) throw new NotFoundException('Key not found');
    await this.assertLead(key.club_id, userId);
    await this.keyRepo.update({ id: keyId }, { revoked_at: new Date() });
  }

  /** Who a presented key belongs to, or null. Constant-time on the hash. */
  async authenticate(raw: string): Promise<ApiKeyPrincipal | null> {
    if (!raw.startsWith('msh_') || raw.length < 20 || raw.length > 100)
      return null;
    const key = await this.keyRepo.findOne({
      where: { prefix: raw.slice(0, KEY_PREFIX_LENGTH), revoked_at: IsNull() },
    });
    if (!key) return null;
    const a = Buffer.from(sha256(raw), 'hex');
    const b = Buffer.from(key.key_hash, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    // Record use, at most every five minutes.
    if (
      !key.last_used_at ||
      Date.now() - key.last_used_at.getTime() > 5 * 60e3
    ) {
      void this.keyRepo
        .update({ id: key.id }, { last_used_at: new Date() })
        .catch(() => {});
    }
    return { key_id: key.id, club_id: key.club_id, scopes: key.scopes };
  }

  // ── Webhooks ─────────────────────────────────────────────────────────────

  async listHooks(clubId: string, userId: string) {
    await this.assertLead(clubId, userId);
    return this.hookRepo.find({
      where: { club_id: clubId },
      order: { created_at: 'DESC' },
    });
  }

  /** The signing secret is returned only here, once. */
  async createHook(
    clubId: string,
    url: string,
    events: string[],
    userId: string,
  ) {
    await this.assertLead(clubId, userId);
    await this.checkUrl(url);
    const types = this.checkEvents(events);
    const secret = `whsec_${randomBytes(24).toString('base64url')}`;
    const saved = await this.hookRepo.save(
      this.hookRepo.create({
        club_id: clubId,
        url,
        events: types,
        secret,
        created_by: userId,
      }),
    );
    const { secret: _s, ...rest } = saved;
    return { ...rest, secret };
  }

  async updateHook(
    hookId: string,
    patch: { url?: string; events?: string[]; active?: boolean },
    userId: string,
  ) {
    const hook = await this.findHook(hookId);
    await this.assertLead(hook.club_id, userId);
    if (patch.url !== undefined) {
      await this.checkUrl(patch.url);
      hook.url = patch.url;
    }
    if (patch.events !== undefined)
      hook.events = this.checkEvents(patch.events);
    if (patch.active !== undefined) {
      hook.active = patch.active;
      if (patch.active) hook.failures = 0;
    }
    return this.hookRepo.save(hook);
  }

  async deleteHook(hookId: string, userId: string) {
    const hook = await this.findHook(hookId);
    await this.assertLead(hook.club_id, userId);
    await this.hookRepo.delete({ id: hookId });
  }

  async deliveries(hookId: string, userId: string) {
    const hook = await this.findHook(hookId);
    await this.assertLead(hook.club_id, userId);
    return this.deliveryRepo.find({
      where: { webhook_id: hookId },
      order: { created_at: 'DESC' },
      take: 30,
    });
  }

  /** Sends a "ping" so the club can check its receiver. */
  async ping(hookId: string, userId: string) {
    const hook = await this.findHook(hookId);
    await this.assertLead(hook.club_id, userId);
    const delivery_id = await this.enqueue(hook.id, 'ping', {
      message: 'Hello from Mesh',
    });
    return { delivery_id };
  }

  /**
   * Tells every active hook of a club that wants this kind of event. Never
   * throws: a webhook problem must not break the action that caused it.
   */
  async emit(
    clubId: string,
    type: Exclude<WebhookEventType, 'ping'>,
    data: unknown,
  ): Promise<void> {
    try {
      const hooks = await this.hookRepo
        .createQueryBuilder('h')
        .where('h.club_id = :clubId AND h.active', { clubId })
        .andWhere(':type = ANY(h.events)', { type })
        .getMany();
      await Promise.all(hooks.map((h) => this.enqueue(h.id, type, data)));
    } catch (err) {
      this.logger.error({ err, clubId, type }, 'Could not queue webhooks');
    }
  }

  /**
   * One delivery attempt, run by the queue. Throws on failure so the queue
   * retries with backoff; the last failed attempt counts against the hook.
   */
  async deliver(
    job: WebhookJob,
    attempt: number,
    finalAttempt: boolean,
  ): Promise<void> {
    const hook = await this.hookRepo
      .createQueryBuilder('h')
      .addSelect('h.secret')
      .where('h.id = :id', { id: job.webhook_id })
      .getOne();
    if (!hook || !hook.active) return; // deleted or paused since queued

    const body = JSON.stringify({
      id: job.delivery_id,
      type: job.type,
      created_at: job.occurred_at,
      data: job.data,
    });
    const ts = Math.floor(Date.now() / 1000);
    const started = Date.now();
    let status: number | null = null;
    let error: string | null = null;
    try {
      await this.checkUrl(hook.url);
      const res = await fetch(hook.url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mesh-Webhooks/1',
          'x-mesh-event': job.type,
          'x-mesh-delivery': job.delivery_id,
          'x-mesh-timestamp': String(ts),
          'x-mesh-signature': `t=${ts},v1=${signWebhook(hook.secret, ts, body)}`,
        },
        body,
      });
      status = res.status;
      if (!res.ok) error = `Receiver answered ${res.status}`;
    } catch (err) {
      error =
        err instanceof Error ? err.message.slice(0, 300) : 'Delivery failed';
    }

    const ok = !error;
    await this.deliveryRepo.save(
      this.deliveryRepo.create({
        id: job.delivery_id,
        attempt,
        webhook_id: hook.id,
        event: job.type,
        status_code: status,
        ok,
        error,
        duration_ms: Date.now() - started,
      }),
    );

    if (ok) {
      await this.hookRepo.update(
        { id: hook.id },
        { failures: 0, last_status: status, last_delivery_at: new Date() },
      );
      return;
    }
    if (finalAttempt) {
      const failures = hook.failures + 1;
      const pause = failures >= MAX_FAILURES;
      await this.hookRepo.update(
        { id: hook.id },
        {
          failures,
          last_status: status,
          last_delivery_at: new Date(),
          ...(pause ? { active: false } : {}),
        },
      );
      if (pause) {
        void this.inbox.notify(await this.leadIds(hook.club_id), {
          kind: 'webhook_paused',
          title: 'A webhook was paused',
          body: `${hook.url} failed ${failures} times in a row. Fix the receiver, then turn it back on.`,
          link: `/manage/clubs/${hook.club_id}/developers`,
        });
      }
    }
    throw new Error(error ?? 'Delivery failed');
  }

  // ── helpers ──

  private async enqueue(
    webhookId: string,
    type: WebhookEventType,
    data: unknown,
  ) {
    const delivery_id = randomUUID();
    await this.queue.add(
      type,
      {
        webhook_id: webhookId,
        delivery_id,
        type,
        data,
        occurred_at: new Date().toISOString(),
      },
      {
        attempts: 6,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    );
    return delivery_id;
  }

  private checkEvents(events: string[]): WebhookEventType[] {
    const bad = events.filter(
      (e) => !(WEBHOOK_EVENTS as readonly string[]).includes(e),
    );
    if (bad.length)
      throw new BadRequestException(`Unknown event: ${bad.join(', ')}`);
    if (!events.length)
      throw new BadRequestException('Pick at least one event.');
    return [...new Set(events)] as WebhookEventType[];
  }

  /**
   * Public HTTPS addresses only, so a webhook can't be pointed at the
   * server's own network. WEBHOOKS_ALLOW_PRIVATE=true lifts this for local
   * development, never in production.
   */
  private async checkUrl(url: string) {
    if (url.length > 500)
      throw new BadRequestException('That URL is too long.');
    if (
      process.env.WEBHOOKS_ALLOW_PRIVATE === 'true' &&
      process.env.NODE_ENV !== 'production'
    ) {
      if (!/^https?:\/\/[^\s]+$/.test(url))
        throw new BadRequestException('Enter a full http(s) URL.');
      return;
    }
    await validateBeforeFetch(url);
  }

  private async findHook(id: string) {
    const hook = await this.hookRepo.findOne({ where: { id } });
    if (!hook) throw new NotFoundException('Webhook not found');
    return hook;
  }

  private async leadIds(clubId: string) {
    const rows = await this.membershipRepo.find({
      where: {
        club_id: clubId,
        role: MembershipRole.LEAD,
        deleted_at: IsNull(),
      },
      select: { user_id: true },
    });
    return rows.map((r) => r.user_id);
  }

  /** Keys and webhooks reach club data outside Mesh, so only leads manage them. */
  private async assertLead(clubId: string, userId: string) {
    const ok = await this.membershipRepo.exists({
      where: {
        club_id: clubId,
        user_id: userId,
        role: In([MembershipRole.LEAD]),
        deleted_at: IsNull(),
      },
    });
    if (!ok)
      throw new ForbiddenException(
        'Only club leads can manage API keys and webhooks.',
      );
  }
}
