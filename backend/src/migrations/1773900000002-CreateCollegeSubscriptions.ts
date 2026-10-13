import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCollegeSubscriptions1773900000002 implements MigrationInterface {
  name = 'CreateCollegeSubscriptions1773900000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // Enum for subscription lifecycle states.
    // TRIAL      — within the free trial window
    // ACTIVE     — paid and current
    // PAST_DUE   — payment failed; grace period before suspension
    // CANCELLED  — explicitly cancelled; no access after period_end
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TYPE "college_subscription_status_enum"
        AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED')
    `);

    // ------------------------------------------------------------------ //
    // college_subscriptions
    //
    // One active row per college at any time. Multiple rows are allowed
    // (for history) but only the row with status IN ('TRIAL','ACTIVE')
    // and period_end > NOW() is treated as the live subscription.
    //
    // razorpay_subscription_id is nullable (only populated once a paid
    // subscription exists). Declared VARCHAR explicitly to avoid the
    // DataTypeNotSupportedError raised when TypeORM infers a type from
    // a `string | null` column.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TABLE "college_subscriptions" (
        "id"                        UUID                                NOT NULL DEFAULT uuid_generate_v4(),
        "college_id"                UUID                                NOT NULL,
        "plan_id"                   UUID                                NOT NULL,
        "status"                    "college_subscription_status_enum"  NOT NULL DEFAULT 'TRIAL',
        "period_start"              TIMESTAMP                           NOT NULL,
        "period_end"                TIMESTAMP                           NOT NULL,
        "trial_ends_at"             TIMESTAMP,
        "razorpay_subscription_id"  VARCHAR(255),
        "created_at"                TIMESTAMP                           NOT NULL DEFAULT now(),
        "updated_at"                TIMESTAMP                           NOT NULL DEFAULT now(),

        CONSTRAINT "PK_college_subscriptions"           PRIMARY KEY ("id"),
        CONSTRAINT "FK_college_subscriptions_college"   FOREIGN KEY ("college_id")
          REFERENCES "colleges" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_college_subscriptions_plan"      FOREIGN KEY ("plan_id")
          REFERENCES "subscription_plans" ("id") ON DELETE RESTRICT
      )
    `);

    // Speeds up FeatureFlagService.isEnabled() and BillingService.getBillingStatus()
    // which both filter by college_id first.
    await queryRunner.query(`
      CREATE INDEX "IDX_college_subscriptions_college_id"
        ON "college_subscriptions" ("college_id")
    `);

    // Partial index for fast "what is this college's active subscription?" lookups.
    // Only TRIAL and ACTIVE rows are considered live; PAST_DUE and CANCELLED are
    // historical records and should not appear in this index.
    await queryRunner.query(`
      CREATE INDEX "IDX_college_subscriptions_active"
        ON "college_subscriptions" ("college_id", "period_end")
        WHERE status IN ('TRIAL', 'ACTIVE')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_college_subscriptions_active"`);
    await queryRunner.query(
      `DROP INDEX "IDX_college_subscriptions_college_id"`,
    );
    await queryRunner.query(`DROP TABLE "college_subscriptions"`);
    await queryRunner.query(`DROP TYPE "college_subscription_status_enum"`);
  }
}
