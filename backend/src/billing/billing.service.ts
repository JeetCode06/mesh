import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import Razorpay from 'razorpay';
import {
  CollegeSubscription,
  SubscriptionStatus,
} from './entities/college-subscription.entity';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import { CollegeFeature } from './entities/college-feature.entity';
import { FeatureFlagService } from './feature-flag.service';
import { UsageLimitsService } from './usage-limits.service';
import { PlanFeature } from '../common/enums/plan-feature.enum';

const TRIAL_DAYS = 30;

// How many billing cycles a Razorpay Subscription runs before auto-expiry.
// 120 months = 10 years, effectively perpetual. Colleges cancel explicitly.
const SUBSCRIPTION_TOTAL_COUNT = 120;

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly razorpay: Razorpay | null = null;

  constructor(
    @InjectRepository(CollegeSubscription)
    private readonly subscriptionRepo: Repository<CollegeSubscription>,

    @InjectRepository(SubscriptionPlan)
    private readonly planRepo: Repository<SubscriptionPlan>,

    @InjectRepository(CollegeFeature)
    private readonly featureRepo: Repository<CollegeFeature>,

    private readonly featureFlagService: FeatureFlagService,
    private readonly usageLimitsService: UsageLimitsService,
    private readonly configService: ConfigService,

    @InjectQueue('emails')
    private readonly emailQueue: Queue,
  ) {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (keyId && keySecret) {
      this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      this.logger.log('Razorpay initialised in BillingService');
    } else {
      this.logger.warn(
        'Razorpay credentials not configured — subscription upgrades disabled.',
      );
    }
  }

  // ─── JWT helper ───────────────────────────────────────────────────────────

  /** Used by auth.service.ts to stamp plan name into JWT. */
  async getActivePlanName(collegeId: string): Promise<string | null> {
    return this.featureFlagService.getActivePlanName(collegeId);
  }

  // ─── Trial ────────────────────────────────────────────────────────────────

  /**
   * Creates a 30-day TRIAL subscription for a newly onboarded college.
   * Called by PlatformService.onboard() immediately after college creation.
   * Schedules 3 BullMQ reminder emails: 5d, 2d, and 0d before trial expiry.
   */
  async startTrial(
    collegeId: string,
    adminEmail: string,
    collegeName: string,
  ): Promise<CollegeSubscription> {
    const existing = await this.subscriptionRepo.findOne({
      where: { collegeId },
    });
    if (existing) {
      throw new BadRequestException(
        'A subscription already exists for this college.',
      );
    }

    const trialPlan = await this.planRepo.findOne({
      where: { name: 'TRIAL', isActive: true },
    });
    if (!trialPlan)
      throw new NotFoundException('TRIAL plan not found. Run migrations.');

    const now = new Date();
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DAYS);

    const sub = this.subscriptionRepo.create({
      collegeId,
      planId: trialPlan.id,
      status: SubscriptionStatus.TRIAL,
      periodStart: now,
      periodEnd: trialEndsAt,
      trialEndsAt,
    });
    const saved = await this.subscriptionRepo.save(sub);

    await this.scheduleTrialReminders(
      collegeId,
      adminEmail,
      collegeName,
      trialEndsAt,
    );
    return saved;
  }

  // ─── Billing status ───────────────────────────────────────────────────────

  async getBillingStatus(collegeId: string): Promise<Record<string, unknown>> {
    // SUPERADMIN has null collegeId
    if (!collegeId) {
      throw new BadRequestException(
        'College ID is required. SUPERADMIN users must specify a college.',
      );
    }

    const sub = await this.featureFlagService.getActiveSubscription(collegeId);
    if (!sub) {
      return { status: 'NO_SUBSCRIPTION', plan: null, usage: null };
    }

    const [eventUsage, storageUsage] = await Promise.all([
      this.usageLimitsService.checkEventLimit(collegeId),
      this.usageLimitsService.getStorageUsed(collegeId),
    ]);

    const daysRemaining = sub.trialEndsAt
      ? Math.max(
          0,
          Math.ceil((sub.trialEndsAt.getTime() - Date.now()) / 86_400_000),
        )
      : null;

    return {
      status: sub.status,
      plan: sub.plan.name,
      priceInr: sub.plan.priceInrMonthly,
      periodStart: sub.periodStart,
      periodEnd: sub.periodEnd,
      trialEndsAt: sub.trialEndsAt,
      daysRemaining,
      features: sub.plan.features,
      usage: {
        events: eventUsage,
        storageMb: storageUsage.estimatedMb,
        students: { limit: sub.plan.maxStudents },
      },
      razorpaySubscriptionId: sub.razorpaySubscriptionId,
    };
  }

  // ─── Feature overrides ────────────────────────────────────────────────────

  async setFeatureOverride(
    collegeId: string,
    feature: PlanFeature,
    enabled: boolean,
  ): Promise<CollegeFeature> {
    const existing = await this.featureRepo.findOne({
      where: { collegeId, feature },
    });

    let saved: CollegeFeature;
    if (existing) {
      existing.enabled = enabled;
      saved = await this.featureRepo.save(existing);
    } else {
      saved = await this.featureRepo.save(
        this.featureRepo.create({ collegeId, feature, enabled }),
      );
    }

    await this.featureFlagService.invalidateCache(collegeId);
    return saved;
  }

  // ─── Upgrade ──────────────────────────────────────────────────────────────

  /**
   * Initiates a subscription upgrade for a college.
   *
   * Flow:
   *   1. Validate plan exists and is active (not TRIAL)
   *   2. Guard against duplicate active subscriptions on the same plan
   *   3. Lazily create a Razorpay Plan for this tier if one doesn't exist yet
   *      (plan.razorpayPlanId is stored permanently after first creation)
   *   4. Create a Razorpay Subscription — returns a short_url for the admin
   *   5. Persist a pending college_subscriptions row with razorpaySubscriptionId
   *   6. Return short_url — admin opens it, completes UPI/card payment
   *
   * The subscription status moves TRIAL → ACTIVE when Razorpay fires
   * subscription.activated on POST /admin/billing/webhook.
   */
  async initiateUpgrade(
    collegeId: string,
    planName: string,
    adminEmail: string,
  ): Promise<{
    message: string;
    shortUrl: string | null;
    razorpaySubscriptionId: string | null;
  }> {
    // SUPERADMIN has collegeId=null in JWT — guard against it
    if (!collegeId) {
      throw new BadRequestException(
        'College ID is required for upgrades. SUPERADMIN users must specify a college.',
      );
    }

    if (!this.razorpay) {
      throw new BadRequestException(
        'Razorpay is not configured on this server. ' +
          'Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.',
      );
    }

    const plan = await this.planRepo.findOne({
      where: { name: planName, isActive: true },
    });
    if (!plan)
      throw new NotFoundException(
        `Plan "${planName}" not found or is no longer available.`,
      );
    if (plan.name === 'TRIAL')
      throw new BadRequestException('Cannot upgrade to the TRIAL plan.');

    // Guard: don't create a second active subscription on the same plan
    const currentSub =
      await this.featureFlagService.getActiveSubscription(collegeId);
    if (
      currentSub &&
      currentSub.status === SubscriptionStatus.ACTIVE &&
      currentSub.plan.name === planName
    ) {
      throw new BadRequestException(
        `College is already on the ${planName} plan.`,
      );
    }

    // Step 1: Ensure a Razorpay Plan object exists for this tier
    const razorpayPlanId = await this.ensureRazorpayPlan(plan);

    // Step 2: Create Razorpay Subscription
    let razorpaySubscription: { id: string; short_url: string };
    try {
      razorpaySubscription = await (this.razorpay.subscriptions as any).create({
        plan_id: razorpayPlanId,
        total_count: SUBSCRIPTION_TOTAL_COUNT,
        quantity: 1,
        notify_info: { notify_email: adminEmail },
        notes: { college_id: collegeId, plan_name: planName },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Razorpay subscription creation failed for college ${collegeId}: ${msg}`,
      );
      throw new BadRequestException(
        'Failed to create subscription with Razorpay. Please try again.',
      );
    }

    // Step 3: Persist a pending subscription row.
    // Status stays at current level (TRIAL or PAST_DUE) until
    // subscription.activated webhook fires and calls onSubscriptionActivated().
    const now = new Date();
    const pendingEnd = this.addMonths(now, 1);

    const pendingSub =
      currentSub ??
      this.subscriptionRepo.create({
        collegeId,
        planId: plan.id,
        status: SubscriptionStatus.TRIAL,
        periodStart: now,
        periodEnd: pendingEnd,
      });

    pendingSub.planId = plan.id;
    pendingSub.razorpaySubscriptionId = razorpaySubscription.id;
    await this.subscriptionRepo.save(pendingSub);

    this.logger.log(
      `Upgrade initiated for college ${collegeId} → plan ${planName} ` +
        `(Razorpay subscription: ${razorpaySubscription.id})`,
    );

    return {
      message: `Upgrade to ${planName} initiated. Complete payment at the provided link.`,
      shortUrl: razorpaySubscription.short_url,
      razorpaySubscriptionId: razorpaySubscription.id,
    };
  }

  // ─── Subscription webhook handler ─────────────────────────────────────────

  /**
   * Handles Razorpay subscription lifecycle events.
   * Called from BillingController POST /admin/billing/webhook after IP + HMAC checks.
   *
   * Events:
   *   subscription.activated — first payment done; TRIAL → ACTIVE
   *   subscription.charged   — recurring charge succeeded; extend period_end
   *   subscription.halted    — 3 consecutive failures; → PAST_DUE
   *   subscription.cancelled — explicit cancel; → CANCELLED (access until period_end)
   *   subscription.pending   — payment in progress; no state change
   */
  async handleSubscriptionEvent(
    body: Record<string, unknown>,
  ): Promise<{ status: string }> {
    const eventType = body['event'] as string | undefined;
    const eventId = body['event_id'] as string | undefined;

    this.logger.log(
      `Subscription webhook: ${eventType} (${eventId ?? 'no-id'})`,
    );

    // ── Idempotency check ──────────────────────────────────────────────────
    // Razorpay retries failed webhook deliveries. Without this check, a retry
    // of subscription.charged would extend period_end a second time.
    //
    // We attempt to INSERT the event_id into webhook_billing_events. If the row
    // already exists (duplicate key), the INSERT is a no-op and RETURNING yields
    // zero rows — we return 'duplicate' immediately without processing.
    //
    // ⚠️ Requires migration: CREATE TABLE webhook_billing_events (
    //      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    //      event_id varchar NOT NULL,
    //      event_type varchar,
    //      processed_at timestamptz NOT NULL DEFAULT now(),
    //      CONSTRAINT uq_webhook_billing_event_id UNIQUE (event_id)
    //    );
    if (eventId) {
      const inserted = await this.subscriptionRepo.manager.query<
        { id: string }[]
      >(
        `INSERT INTO webhook_billing_events (event_id, event_type)
         VALUES ($1, $2)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING id`,
        [eventId, eventType ?? null],
      );

      if (inserted.length === 0) {
        this.logger.warn(
          `Duplicate webhook event ignored: ${eventType} (${eventId})`,
        );
        return { status: 'duplicate' };
      }
    }
    // ── End idempotency check ───────────────────────────────────────────────

    const payload = body['payload'] as Record<string, unknown> | undefined;
    const subPayload = payload?.['subscription'] as
      | Record<string, unknown>
      | undefined;
    const subEntity = subPayload?.['entity'] as
      | Record<string, unknown>
      | undefined;
    const razorpaySubId = subEntity?.['id'] as string | undefined;

    if (!razorpaySubId) {
      this.logger.warn(
        `Subscription webhook missing subscription ID — event: ${eventType}`,
      );
      return { status: 'ignored' };
    }

    switch (eventType) {
      case 'subscription.activated':
        await this.onSubscriptionActivated(razorpaySubId, subEntity ?? {});
        break;
      case 'subscription.charged':
        await this.onSubscriptionCharged(razorpaySubId, subEntity ?? {});
        break;
      case 'subscription.halted':
        await this.onSubscriptionHalted(razorpaySubId);
        break;
      case 'subscription.cancelled':
        await this.onSubscriptionCancelled(razorpaySubId);
        break;
      case 'subscription.pending':
        this.logger.log(
          `Subscription ${razorpaySubId} payment pending — no state change.`,
        );
        break;
      default:
        this.logger.log(`Unhandled subscription event: ${eventType}`);
    }

    return { status: 'ok' };
  }

  // ─── Private: event handlers ──────────────────────────────────────────────

  /**
   * First payment collected. TRIAL → ACTIVE.
   * Sets period_start / period_end from Razorpay's current_start / current_end.
   */
  private async onSubscriptionActivated(
    razorpaySubId: string,
    subEntity: Record<string, unknown>,
  ): Promise<void> {
    const sub = await this.findSubscriptionByRazorpayId(razorpaySubId);
    if (!sub) return;

    const currentStart = subEntity['current_start'] as number | undefined;
    const currentEnd = subEntity['current_end'] as number | undefined;

    sub.status = SubscriptionStatus.ACTIVE;
    sub.trialEndsAt = null;
    sub.periodStart = currentStart ? new Date(currentStart * 1000) : new Date();
    sub.periodEnd = currentEnd
      ? new Date(currentEnd * 1000)
      : this.addMonths(new Date(), 1);

    await this.subscriptionRepo.save(sub);
    await this.featureFlagService.invalidateCache(sub.collegeId);

    this.logger.log(
      `Subscription ACTIVATED — college ${sub.collegeId}, ` +
        `period: ${sub.periodStart.toISOString()} → ${sub.periodEnd.toISOString()}`,
    );
  }

  /**
   * Recurring charge succeeded. Extends period_end.
   * Also recovers from PAST_DUE back to ACTIVE if a halted sub resumes.
   */
  private async onSubscriptionCharged(
    razorpaySubId: string,
    subEntity: Record<string, unknown>,
  ): Promise<void> {
    const sub = await this.findSubscriptionByRazorpayId(razorpaySubId);
    if (!sub) return;

    const currentEnd = subEntity['current_end'] as number | undefined;

    sub.status = SubscriptionStatus.ACTIVE;
    sub.periodEnd = currentEnd
      ? new Date(currentEnd * 1000)
      : this.addMonths(sub.periodEnd, 1);

    await this.subscriptionRepo.save(sub);
    await this.featureFlagService.invalidateCache(sub.collegeId);

    this.logger.log(
      `Subscription CHARGED — college ${sub.collegeId}, ` +
        `new period end: ${sub.periodEnd.toISOString()}`,
    );
  }

  /**
   * Razorpay halts after 3 consecutive payment failures.
   * College moves to PAST_DUE. FeatureFlagService still grants access
   * while status is PAST_DUE (grace period) — features cut off when period_end passes.
   */
  private async onSubscriptionHalted(razorpaySubId: string): Promise<void> {
    const sub = await this.findSubscriptionByRazorpayId(razorpaySubId);
    if (!sub) return;

    sub.status = SubscriptionStatus.PAST_DUE;
    await this.subscriptionRepo.save(sub);
    await this.featureFlagService.invalidateCache(sub.collegeId);

    this.logger.warn(
      `Subscription HALTED (→ PAST_DUE) — college ${sub.collegeId}, ` +
        `Razorpay sub: ${razorpaySubId}`,
    );
  }

  /**
   * Subscription explicitly cancelled (by college admin via Razorpay dashboard
   * or via future cancellation endpoint). College retains access until period_end.
   */
  private async onSubscriptionCancelled(razorpaySubId: string): Promise<void> {
    const sub = await this.findSubscriptionByRazorpayId(razorpaySubId);
    if (!sub) return;

    sub.status = SubscriptionStatus.CANCELLED;
    await this.subscriptionRepo.save(sub);
    await this.featureFlagService.invalidateCache(sub.collegeId);

    this.logger.log(
      `Subscription CANCELLED — college ${sub.collegeId}, ` +
        `access until: ${sub.periodEnd.toISOString()}`,
    );
  }

  // ─── Private: Razorpay Plan management ────────────────────────────────────

  /**
   * Returns the Razorpay Plan ID for a subscription tier, creating it if needed.
   * Plan IDs are stable — stored in subscription_plans.razorpay_plan_id once created.
   */
  private async ensureRazorpayPlan(plan: SubscriptionPlan): Promise<string> {
    if (plan.razorpayPlanId) return plan.razorpayPlanId;
    if (!this.razorpay)
      throw new BadRequestException('Razorpay not configured.');

    this.logger.log(`Creating Razorpay Plan for tier "${plan.name}"...`);

    let razorpayPlan: { id: string };
    try {
      razorpayPlan = await (this.razorpay.plans as any).create({
        period: 'monthly',
        interval: 1,
        item: {
          name: `Mesh ${plan.name}`,
          amount: plan.priceInrMonthly * 100, // Razorpay expects paise
          currency: 'INR',
          description: `Mesh ${plan.name} — monthly subscription`,
        },
        notes: { internal_plan_id: plan.id },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Failed to create Razorpay Plan for "${plan.name}": ${msg}`,
      );
      throw new BadRequestException(
        'Failed to create billing plan. Please try again.',
      );
    }

    // Persist so we never create a duplicate Razorpay Plan for the same tier.
    plan.razorpayPlanId = razorpayPlan.id;
    await this.planRepo.save(plan);

    this.logger.log(
      `Razorpay Plan created for "${plan.name}": ${razorpayPlan.id}`,
    );
    return razorpayPlan.id;
  }

  // ─── Private: helpers ─────────────────────────────────────────────────────

  private async findSubscriptionByRazorpayId(
    razorpaySubId: string,
  ): Promise<CollegeSubscription | null> {
    const sub = await this.subscriptionRepo.findOne({
      where: { razorpaySubscriptionId: razorpaySubId },
      relations: ['plan'],
    });

    if (!sub) {
      this.logger.warn(
        `No college_subscription row found for Razorpay subscription: ${razorpaySubId}`,
      );
    }

    return sub ?? null;
  }

  private addMonths(date: Date, months: number): Date {
    const result = new Date(date);
    result.setMonth(result.getMonth() + months);
    return result;
  }

  private async scheduleTrialReminders(
    collegeId: string,
    adminEmail: string,
    collegeName: string,
    trialEndsAt: Date,
  ): Promise<void> {
    // reminder days: 7, 3, and 1 days before trial expiry (per spec)
    const reminderDays = [7, 3, 1];

    for (const daysBeforeEnd of reminderDays) {
      const fireAt = new Date(trialEndsAt);
      fireAt.setDate(fireAt.getDate() - daysBeforeEnd);
      const delay = Math.max(0, fireAt.getTime() - Date.now());

      try {
        await this.emailQueue.add(
          'send-trial-reminder',
          {
            collegeId,
            adminEmail,
            collegeName,
            daysRemaining: daysBeforeEnd,
            trialEndsAt: trialEndsAt.toISOString(),
          },
          { delay, jobId: `trial-reminder-${collegeId}-${daysBeforeEnd}d` },
        );
      } catch (err: unknown) {
        this.logger.error(
          `Failed to schedule trial reminder (${daysBeforeEnd}d) for college ${collegeId}: ` +
            `${(err as Error).message}`,
        );
      }
    }
  }
}
