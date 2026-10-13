import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Event Series / Recurring Events
 *
 * Creates:
 *   - recurrence_type_enum            (WEEKLY | BIWEEKLY | CUSTOM)
 *   - series_registration_status_enum (CONFIRMED | CANCELLED)
 *   - event_series table
 *   - series_registrations table      (UNIQUE series_id + user_id)
 *   - series_id column on events      (nullable FK to event_series)
 *   - 3 supporting indexes
 */
export class CreateEventSeriesTables1773960000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── Enum types ────────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE "recurrence_type_enum"
        AS ENUM ('WEEKLY', 'BIWEEKLY', 'CUSTOM')
    `);

    await queryRunner.query(`
      CREATE TYPE "series_registration_status_enum"
        AS ENUM ('CONFIRMED', 'CANCELLED')
    `);

    // ── event_series ──────────────────────────────────────────────────────────
    // recurrence JSONB stores:
    //   WEEKLY/BIWEEKLY: { type, first_session_start, session_duration_minutes, end_date }
    //   CUSTOM:          { type, session_dates: string[], session_duration_minutes }
    await queryRunner.query(`
      CREATE TABLE "event_series" (
        "id"                  UUID         NOT NULL DEFAULT uuid_generate_v4(),
        "club_id"             UUID         NOT NULL,
        "title"               VARCHAR(200) NOT NULL,
        "description"         TEXT,
        "recurrence"          JSONB        NOT NULL,
        "certificate_at_end"  BOOLEAN      NOT NULL DEFAULT false,
        "created_at"          TIMESTAMP    NOT NULL DEFAULT now(),
        CONSTRAINT "PK_event_series"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_event_series_club"
          FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_event_series_club_id"
        ON "event_series" ("club_id")
    `);

    // ── series_id on events ───────────────────────────────────────────────────
    // Nullable — only set for child events that belong to a series.
    // SET NULL on series delete keeps child event rows (orphan protection).
    await queryRunner.query(`
      ALTER TABLE "events"
        ADD COLUMN "series_id" UUID,
        ADD CONSTRAINT "FK_events_series"
          FOREIGN KEY ("series_id") REFERENCES "event_series"("id") ON DELETE SET NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_events_series_id"
        ON "events" ("series_id")
        WHERE "series_id" IS NOT NULL
    `);

    // ── series_registrations ──────────────────────────────────────────────────
    // One row per (series, user) — covers all sessions in the series.
    // Individual Registration rows per session are still created for QR scanning
    // and attendance tracking.
    await queryRunner.query(`
      CREATE TABLE "series_registrations" (
        "id"            UUID      NOT NULL DEFAULT uuid_generate_v4(),
        "series_id"     UUID      NOT NULL,
        "user_id"       UUID      NOT NULL,
        "status"        "series_registration_status_enum" NOT NULL DEFAULT 'CONFIRMED',
        "registered_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_series_registrations"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_series_registrations_series_user"
          UNIQUE ("series_id", "user_id"),
        CONSTRAINT "FK_series_registrations_series"
          FOREIGN KEY ("series_id") REFERENCES "event_series"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_series_registrations_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_series_registrations_user_id"
        ON "series_registrations" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX  IF EXISTS "IDX_series_registrations_user_id"`,
    );
    await queryRunner.query(`DROP TABLE  IF EXISTS "series_registrations"`);
    await queryRunner.query(
      `ALTER TABLE "events" DROP CONSTRAINT IF EXISTS "FK_events_series"`,
    );
    await queryRunner.query(`DROP INDEX  IF EXISTS "IDX_events_series_id"`);
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN IF EXISTS "series_id"`,
    );
    await queryRunner.query(`DROP INDEX  IF EXISTS "IDX_event_series_club_id"`);
    await queryRunner.query(`DROP TABLE  IF EXISTS "event_series"`);
    await queryRunner.query(
      `DROP TYPE   IF EXISTS "series_registration_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE   IF EXISTS "recurrence_type_enum"`);
  }
}
