import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Club Recruitment & Applications
 *
 * Creates:
 *   - application_period_status_enum (OPEN | CLOSED | RESULTS_ANNOUNCED)
 *   - application_status_enum        (PENDING | SHORTLISTED | ACCEPTED | REJECTED)
 *   - application_periods table
 *   - applications table  (UNIQUE on application_period_id + user_id)
 *   - 4 supporting indexes
 */
export class CreateRecruitmentTables1773960000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── Enum types ────────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE "application_period_status_enum"
        AS ENUM ('OPEN', 'CLOSED', 'RESULTS_ANNOUNCED')
    `);

    await queryRunner.query(`
      CREATE TYPE "application_status_enum"
        AS ENUM ('PENDING', 'SHORTLISTED', 'ACCEPTED', 'REJECTED')
    `);

    // ── application_periods ───────────────────────────────────────────────────
    // application_form: JSONB array of field definitions, e.g.
    //   [{ name: "Why do you want to join?", type: "text", required: true }]
    await queryRunner.query(`
      CREATE TABLE "application_periods" (
        "id"               UUID         NOT NULL DEFAULT uuid_generate_v4(),
        "club_id"          UUID         NOT NULL,
        "title"            VARCHAR(200) NOT NULL,
        "description"      TEXT,
        "application_form" JSONB        NOT NULL DEFAULT '[]',
        "opens_at"         TIMESTAMP    NOT NULL,
        "closes_at"        TIMESTAMP    NOT NULL,
        "max_applicants"   INTEGER,
        "status"           "application_period_status_enum" NOT NULL DEFAULT 'OPEN',
        "created_at"       TIMESTAMP    NOT NULL DEFAULT now(),
        CONSTRAINT "PK_application_periods"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_application_periods_club"
          FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )
    `);

    // ── applications ──────────────────────────────────────────────────────────
    // answers: JSONB — key = form field name, value = applicant's response
    // reviewed_by SET NULL on user delete preserves audit trail on the row
    await queryRunner.query(`
      CREATE TABLE "applications" (
        "id"                    UUID      NOT NULL DEFAULT uuid_generate_v4(),
        "application_period_id" UUID      NOT NULL,
        "user_id"               UUID      NOT NULL,
        "answers"               JSONB     NOT NULL DEFAULT '{}',
        "status"                "application_status_enum" NOT NULL DEFAULT 'PENDING',
        "reviewer_note"         TEXT,
        "reviewed_by"           UUID,
        "reviewed_at"           TIMESTAMP,
        "created_at"            TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_applications"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_applications_period_user"
          UNIQUE ("application_period_id", "user_id"),
        CONSTRAINT "FK_applications_period"
          FOREIGN KEY ("application_period_id")
          REFERENCES "application_periods"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_applications_user"
          FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_applications_reviewer"
          FOREIGN KEY ("reviewed_by")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    // ── Indexes ───────────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE INDEX "IDX_application_periods_club_id"
        ON "application_periods" ("club_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_application_periods_status"
        ON "application_periods" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_applications_period_id"
        ON "applications" ("application_period_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_applications_user_id"
        ON "applications" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_applications_user_id"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_applications_period_id"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_application_periods_status"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_application_periods_club_id"`,
    );
    await queryRunner.query(`DROP TABLE  IF EXISTS "applications"`);
    await queryRunner.query(`DROP TABLE  IF EXISTS "application_periods"`);
    await queryRunner.query(`DROP TYPE   IF EXISTS "application_status_enum"`);
    await queryRunner.query(
      `DROP TYPE   IF EXISTS "application_period_status_enum"`,
    );
  }
}
