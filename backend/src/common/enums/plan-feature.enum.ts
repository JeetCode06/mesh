// ─────────────────────────────────────────────────────────────────────────────
// PlanFeature enum
//
// CRITICAL: These string values are stored as JSONB keys in the
// subscription_plans.features column. They MUST exactly match the keys seeded
// by migration 1773900000001-CreateSubscriptionPlans.
//
// DO NOT rename values without a corresponding migration that renames the JSONB
// keys in every existing subscription_plans row.
// ─────────────────────────────────────────────────────────────────────────────

export enum PlanFeature {
  NAAC_REPORTS = 'NAAC_REPORTS', // NAAC/NBA PDF export
  CUSTOM_CERTIFICATES = 'CUSTOM_CERTIFICATES', // Branded certificate templates
  ACTIVITY_POINTS = 'ACTIVITY_POINTS', // Activity-points rules + leaderboard
  EVENT_REMINDERS = 'EVENT_REMINDERS', // FCM/email reminder BullMQ jobs
  CLUB_RECRUITMENT = 'CLUB_RECRUITMENT', // Club application flow
  PHOTO_GALLERY = 'PHOTO_GALLERY', // Event photo uploads
  EVENT_SERIES = 'EVENT_SERIES', // Recurring / linked events
  GUEST_ATTENDEES = 'GUEST_ATTENDEES', // Inter-college / external registrations
  VOLUNTEER_SCHEDULING = 'VOLUNTEER_SCHEDULING', // Volunteer shift management
  LIVE_POLLS = 'LIVE_POLLS', // In-event audience polls
}

export type PlanFeatureMap = Record<PlanFeature, boolean>;

// ─────────────────────────────────────────────────────────────────────────────
// PLAN_FEATURE_DEFAULTS
//
// TypeScript mirror of the JSONB values seeded in the DB.
// Used for documentation and type-safe references — the source of truth
// at runtime is always the subscription_plans.features JSONB column.
// ─────────────────────────────────────────────────────────────────────────────
export const PLAN_FEATURE_DEFAULTS: Record<string, PlanFeatureMap> = {
  TRIAL: {
    [PlanFeature.NAAC_REPORTS]: true,
    [PlanFeature.CUSTOM_CERTIFICATES]: true,
    [PlanFeature.ACTIVITY_POINTS]: true,
    [PlanFeature.EVENT_REMINDERS]: true,
    [PlanFeature.CLUB_RECRUITMENT]: true,
    [PlanFeature.PHOTO_GALLERY]: true,
    [PlanFeature.EVENT_SERIES]: true,
    [PlanFeature.GUEST_ATTENDEES]: true,
    [PlanFeature.VOLUNTEER_SCHEDULING]: true,
    [PlanFeature.LIVE_POLLS]: true,
  },
  STARTER: {
    [PlanFeature.NAAC_REPORTS]: true,
    [PlanFeature.CUSTOM_CERTIFICATES]: false,
    [PlanFeature.ACTIVITY_POINTS]: true,
    [PlanFeature.EVENT_REMINDERS]: false,
    [PlanFeature.CLUB_RECRUITMENT]: false,
    [PlanFeature.PHOTO_GALLERY]: false,
    [PlanFeature.EVENT_SERIES]: false,
    [PlanFeature.GUEST_ATTENDEES]: false,
    [PlanFeature.VOLUNTEER_SCHEDULING]: false,
    [PlanFeature.LIVE_POLLS]: false,
  },
  GROWTH: {
    [PlanFeature.NAAC_REPORTS]: true,
    [PlanFeature.CUSTOM_CERTIFICATES]: true,
    [PlanFeature.ACTIVITY_POINTS]: true,
    [PlanFeature.EVENT_REMINDERS]: true,
    [PlanFeature.CLUB_RECRUITMENT]: true,
    [PlanFeature.PHOTO_GALLERY]: true,
    [PlanFeature.EVENT_SERIES]: true,
    [PlanFeature.GUEST_ATTENDEES]: false,
    [PlanFeature.VOLUNTEER_SCHEDULING]: false,
    [PlanFeature.LIVE_POLLS]: false,
  },
  ENTERPRISE: {
    [PlanFeature.NAAC_REPORTS]: true,
    [PlanFeature.CUSTOM_CERTIFICATES]: true,
    [PlanFeature.ACTIVITY_POINTS]: true,
    [PlanFeature.EVENT_REMINDERS]: true,
    [PlanFeature.CLUB_RECRUITMENT]: true,
    [PlanFeature.PHOTO_GALLERY]: true,
    [PlanFeature.EVENT_SERIES]: true,
    [PlanFeature.GUEST_ATTENDEES]: true,
    [PlanFeature.VOLUNTEER_SCHEDULING]: true,
    [PlanFeature.LIVE_POLLS]: true,
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// PLAN_LIMITS
//
// Must match max_events_per_month and max_students seeded in the DB.
// Used as a fallback in UsageLimitsService when no active subscription exists.
// ─────────────────────────────────────────────────────────────────────────────
export const PLAN_LIMITS: Record<
  string,
  { maxEventsPerMonth: number; maxStudents: number }
> = {
  TRIAL: { maxEventsPerMonth: 10, maxStudents: 500 },
  STARTER: { maxEventsPerMonth: 5, maxStudents: 300 },
  GROWTH: { maxEventsPerMonth: 20, maxStudents: 2_000 },
  ENTERPRISE: { maxEventsPerMonth: 999999, maxStudents: 999999 },
};
