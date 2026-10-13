import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubscriptionPlans1773900000001 implements MigrationInterface {
  name = 'CreateSubscriptionPlans1773900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // subscription_plans
    // Stores plan definitions. Rows are seeded here and are effectively
    // static — plan pricing/limits are changed via a new migration, not
    // via the admin API, so that all changes are auditable in git.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TABLE "subscription_plans" (
        "id"                     UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "name"                   VARCHAR(50)   NOT NULL,
        "price_inr_monthly"      INTEGER       NOT NULL DEFAULT 0,
        "max_events_per_month"   INTEGER       NOT NULL DEFAULT 5,
        "max_students"           INTEGER       NOT NULL DEFAULT 200,
        "trial_days"             INTEGER       NOT NULL DEFAULT 0,
        "features"               JSONB         NOT NULL DEFAULT '{}',
        "created_at"             TIMESTAMP     NOT NULL DEFAULT now(),

        CONSTRAINT "PK_subscription_plans" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_subscription_plans_name"  UNIQUE ("name")
      )
    `);

    // ------------------------------------------------------------------ //
    // Seed the four canonical plans.
    //
    // Feature flags match the PlanFeature enum in
    // src/common/enums/plan-feature.enum.ts:
    //
    //   NAAC_REPORTS         — NAAC/NBA PDF export
    //   CUSTOM_CERTIFICATES  — branded cert templates
    //   ACTIVITY_POINTS      — activity-points rules + leaderboard
    //   EVENT_REMINDERS      — FCM/email reminder jobs
    //   CLUB_RECRUITMENT     — club application flow
    //   PHOTO_GALLERY        — event photo uploads
    //   EVENT_SERIES         — recurring / linked events
    //   GUEST_ATTENDEES      — inter-college / external registrations
    //   VOLUNTEER_SCHEDULING — volunteer shift management
    //   LIVE_POLLS           — in-event audience polls
    //
    // TRIAL has all features on so colleges can evaluate the full product.
    // ENTERPRISE limits are 999999 (treated as ∞ in application code).
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      INSERT INTO "subscription_plans"
        ("name", "price_inr_monthly", "max_events_per_month", "max_students", "trial_days", "features")
      VALUES
        (
          'TRIAL', 0, 10, 500, 30,
          '{
            "NAAC_REPORTS": true,
            "CUSTOM_CERTIFICATES": true,
            "ACTIVITY_POINTS": true,
            "EVENT_REMINDERS": true,
            "CLUB_RECRUITMENT": true,
            "PHOTO_GALLERY": true,
            "EVENT_SERIES": true,
            "GUEST_ATTENDEES": true,
            "VOLUNTEER_SCHEDULING": true,
            "LIVE_POLLS": true
          }'
        ),
        (
          'STARTER', 2999, 5, 300, 0,
          '{
            "NAAC_REPORTS": true,
            "CUSTOM_CERTIFICATES": false,
            "ACTIVITY_POINTS": true,
            "EVENT_REMINDERS": false,
            "CLUB_RECRUITMENT": false,
            "PHOTO_GALLERY": false,
            "EVENT_SERIES": false,
            "GUEST_ATTENDEES": false,
            "VOLUNTEER_SCHEDULING": false,
            "LIVE_POLLS": false
          }'
        ),
        (
          'GROWTH', 6999, 20, 2000, 0,
          '{
            "NAAC_REPORTS": true,
            "CUSTOM_CERTIFICATES": true,
            "ACTIVITY_POINTS": true,
            "EVENT_REMINDERS": true,
            "CLUB_RECRUITMENT": true,
            "PHOTO_GALLERY": true,
            "EVENT_SERIES": true,
            "GUEST_ATTENDEES": false,
            "VOLUNTEER_SCHEDULING": false,
            "LIVE_POLLS": false
          }'
        ),
        (
          'ENTERPRISE', 14999, 999999, 999999, 0,
          '{
            "NAAC_REPORTS": true,
            "CUSTOM_CERTIFICATES": true,
            "ACTIVITY_POINTS": true,
            "EVENT_REMINDERS": true,
            "CLUB_RECRUITMENT": true,
            "PHOTO_GALLERY": true,
            "EVENT_SERIES": true,
            "GUEST_ATTENDEES": true,
            "VOLUNTEER_SCHEDULING": true,
            "LIVE_POLLS": true
          }'
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "subscription_plans"`);
  }
}
