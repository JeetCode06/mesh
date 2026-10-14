import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { createHash } from 'crypto';
import {
  IntegrationsService,
  signWebhook,
  WEBHOOK_QUEUE,
} from './integrations.service';
import { ApiKeyGuard, REQUIRED_SCOPE } from './api-key.guard';
import {
  ClubApiKey,
  ClubWebhook,
  WebhookDelivery,
} from './entities/integrations.entities';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';

describe('IntegrationsService', () => {
  let service: IntegrationsService;
  let keys: Record<string, jest.Mock>;
  let hooks: Record<string, jest.Mock>;
  let deliveries: Record<string, jest.Mock>;
  let queue: { add: jest.Mock };
  let inbox: { notify: jest.Mock };
  let hookRow: Partial<ClubWebhook> | null;
  const fetchMock = jest.fn();

  beforeAll(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
    process.env.WEBHOOKS_ALLOW_PRIVATE = 'true';
  });

  afterAll(() => {
    delete process.env.WEBHOOKS_ALLOW_PRIVATE;
  });

  beforeEach(async () => {
    fetchMock.mockReset();
    hookRow = null;
    keys = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn((v: object) => Promise.resolve({ id: 'k1', ...v })),
      create: jest.fn((v: object) => v),
      update: jest.fn().mockResolvedValue({}),
    };
    const qb = {
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn(() => Promise.resolve(hookRow)),
      getMany: jest.fn(() => Promise.resolve(hookRow ? [hookRow] : [])),
    };
    hooks = {
      createQueryBuilder: jest.fn(() => qb),
      save: jest.fn((v: object) => Promise.resolve({ id: 'h1', ...v })),
      create: jest.fn((v: object) => v),
      update: jest.fn().mockResolvedValue({}),
      findOne: jest.fn(),
    };
    deliveries = { save: jest.fn(), create: jest.fn((v: object) => v) };
    queue = { add: jest.fn() };
    inbox = { notify: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationsService,
        { provide: getRepositoryToken(ClubApiKey), useValue: keys },
        { provide: getRepositoryToken(ClubWebhook), useValue: hooks },
        { provide: getRepositoryToken(WebhookDelivery), useValue: deliveries },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: {
            exists: jest.fn(({ where }: { where: { user_id: string } }) =>
              Promise.resolve(where.user_id === 'lead'),
            ),
            find: jest.fn().mockResolvedValue([{ user_id: 'lead' }]),
          },
        },
        { provide: getQueueToken(WEBHOOK_QUEUE), useValue: queue },
        { provide: InboxService, useValue: inbox },
        {
          provide: 'PinoLogger:IntegrationsService',
          useValue: { error: jest.fn() },
        },
      ],
    }).compile();
    service = module.get(IntegrationsService);
  });

  describe('API keys', () => {
    it('shows the key once and keeps only its hash', async () => {
      const out = await service.createKey(
        'c1',
        ' Website ',
        ['events:read'],
        'lead',
      );
      expect(out.key).toMatch(/^msh_[\w-]{32}$/);
      const stored = keys.save.mock.calls[0][0];
      expect(stored.key_hash).toBe(
        createHash('sha256').update(out.key).digest('hex'),
      );
      expect(stored).not.toHaveProperty('key');
      expect(out).not.toHaveProperty('key_hash');
      expect(stored.prefix).toBe(out.key.slice(0, 12));
    });

    it('only leads make keys, with known scopes', async () => {
      await expect(
        service.createKey('c1', 'x', ['events:read'], 'core'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.createKey('c1', 'x', ['admin:all'], 'lead'),
      ).rejects.toThrow('Unknown scope');
    });

    it('authenticates the right key and refuses a wrong one', async () => {
      const { key } = await service.createKey(
        'c1',
        'Site',
        ['events:read'],
        'lead',
      );
      const row = {
        id: 'k1',
        club_id: 'c1',
        scopes: ['events:read'],
        key_hash: keys.save.mock.calls[0][0].key_hash,
        last_used_at: null,
      };
      keys.findOne.mockResolvedValue(row);
      expect(await service.authenticate(key)).toEqual({
        key_id: 'k1',
        club_id: 'c1',
        scopes: ['events:read'],
      });
      expect(
        await service.authenticate(
          key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A'),
        ),
      ).toBeNull();
      expect(await service.authenticate('Bearer nonsense')).toBeNull();
    });
  });

  describe('scope guard', () => {
    const ctx = (headers: Record<string, string>, scope?: string) => {
      const req = { headers } as Record<string, unknown>;
      return {
        req,
        ctx: {
          switchToHttp: () => ({ getRequest: () => req }),
          getHandler: () =>
            scope ? Object.assign(() => 0, { scope }) : () => 0,
        } as never,
        reflector: {
          get: jest.fn((key: string) =>
            key === REQUIRED_SCOPE ? scope : undefined,
          ),
        } as unknown as Reflector,
      };
    };

    it('needs a key, and the scope the route asks for', async () => {
      const auth = jest.spyOn(service, 'authenticate');
      auth.mockResolvedValue({
        key_id: 'k1',
        club_id: 'c1',
        scopes: ['events:read'],
      });

      const a = ctx({ authorization: 'Bearer msh_x' }, 'events:read');
      expect(
        await new ApiKeyGuard(service, a.reflector).canActivate(a.ctx),
      ).toBe(true);
      expect(a.req.apiKey).toMatchObject({ club_id: 'c1' });

      const b = ctx({ 'x-api-key': 'msh_x' }, 'members:read');
      await expect(
        new ApiKeyGuard(service, b.reflector).canActivate(b.ctx),
      ).rejects.toThrow(ForbiddenException);

      auth.mockResolvedValue(null);
      const c = ctx({}, undefined);
      await expect(
        new ApiKeyGuard(service, c.reflector).canActivate(c.ctx),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('webhooks', () => {
    it('queues one delivery per interested hook, with retries', async () => {
      hookRow = {
        id: 'h1',
        club_id: 'c1',
        events: ['event.published'],
        active: true,
      };
      await service.emit('c1', 'event.published', { event: { id: 'e1' } });
      expect(queue.add).toHaveBeenCalledWith(
        'event.published',
        expect.objectContaining({ webhook_id: 'h1', type: 'event.published' }),
        expect.objectContaining({ attempts: 6 }),
      );
    });

    it('signs each delivery so the receiver can trust it', async () => {
      hookRow = {
        id: 'h1',
        club_id: 'c1',
        url: 'http://localhost:4545/hook',
        secret: 'whsec_test',
        active: true,
        failures: 0,
      };
      fetchMock.mockResolvedValue({ ok: true, status: 200 });
      await service.deliver(
        {
          webhook_id: 'h1',
          delivery_id: 'd1',
          type: 'ping',
          data: { a: 1 },
          occurred_at: '2026-10-14T00:00:00Z',
        },
        1,
        false,
      );
      const [, init] = fetchMock.mock.calls[0];
      const ts = Number(init.headers['x-mesh-timestamp']);
      expect(init.headers['x-mesh-signature']).toBe(
        `t=${ts},v1=${signWebhook('whsec_test', ts, init.body)}`,
      );
      expect(JSON.parse(init.body)).toMatchObject({
        id: 'd1',
        type: 'ping',
        data: { a: 1 },
      });
      expect(hooks.update).toHaveBeenCalledWith(
        { id: 'h1' },
        expect.objectContaining({ failures: 0, last_status: 200 }),
      );
    });

    it('retries failures, and pauses a hook that keeps failing', async () => {
      hookRow = {
        id: 'h1',
        club_id: 'c1',
        url: 'http://localhost:4545/hook',
        secret: 's',
        active: true,
        failures: 19,
      };
      fetchMock.mockResolvedValue({ ok: false, status: 500 });
      const job = {
        webhook_id: 'h1',
        delivery_id: 'd1',
        type: 'ping' as const,
        data: {},
        occurred_at: '',
      };
      await expect(service.deliver(job, 1, false)).rejects.toThrow('500');
      expect(hooks.update).not.toHaveBeenCalled();
      await expect(service.deliver(job, 6, true)).rejects.toThrow('500');
      expect(hooks.update).toHaveBeenCalledWith(
        { id: 'h1' },
        expect.objectContaining({ failures: 20, active: false }),
      );
      expect(inbox.notify).toHaveBeenCalledWith(
        ['lead'],
        expect.objectContaining({ kind: 'webhook_paused' }),
      );
    });

    it('skips hooks paused or deleted since the event was queued', async () => {
      hookRow = { id: 'h1', active: false };
      await service.deliver(
        {
          webhook_id: 'h1',
          delivery_id: 'd1',
          type: 'ping',
          data: {},
          occurred_at: '',
        },
        1,
        false,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
