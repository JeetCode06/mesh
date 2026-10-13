import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCollegeFeatures1773900000003 implements MigrationInterface {
  name = 'CreateCollegeFeatures1773900000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // college_features
    //
    // Per-college feature flag overrides. Takes precedence over the
    // plan's JSONB feature defaults in FeatureFlagService.isEnabled():
    //
    //   Redis cache (5-min TTL)
    //     → college_features row (this table)
    //     → subscription_plans.features JSONB default
    //     → expired trial check (force-disable everything)
    //
    // Managed exclusively via PATCH /admin/billing/feature-override
    // (SUPERADMIN only) — used to grant temporary feature access to a
    // specific college (e.g. during a sales demo) without upgrading
    // their plan.
    //
    // feature column stores a PlanFeature enum value as a string.
    // Using varchar rather than a Postgres enum so new features can be
    // added without a migration that alters an enum type (which locks
    // the table on Postgres < 12 and still requires a migration on 15).
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TABLE "college_features" (
        "id"          UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "college_id"  UUID          NOT NULL,
        "feature"     VARCHAR(100)  NOT NULL,
        "enabled"     BOOLEAN       NOT NULL DEFAULT false,
        "created_at"  TIMESTAMP     NOT NULL DEFAULT now(),
        "updated_at"  TIMESTAMP     NOT NULL DEFAULT now(),

        CONSTRAINT "PK_college_features" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_college_features_college_feature" UNIQUE ("college_id", "feature"),
        CONSTRAINT "FK_college_features_college" FOREIGN KEY ("college_id")
          REFERENCES "colleges" ("id") ON DELETE CASCADE
      )
    `);

    // FeatureFlagService reads this table after a Redis miss.
    // The unique constraint above already creates an implicit index on
    // (college_id, feature), but an explicit named index makes EXPLAIN
    // output readable and lets us drop it independently if needed.
    await queryRunner.query(`
      CREATE INDEX "IDX_college_features_college_id"
        ON "college_features" ("college_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_college_features_college_id"`);
    await queryRunner.query(`DROP TABLE "college_features"`);
  }
}
