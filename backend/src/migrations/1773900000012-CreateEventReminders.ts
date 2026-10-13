import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEventReminders1773900000012 implements MigrationInterface {
  name = 'CreateEventReminders1773900000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // reminder_type enum
    // 1_HOUR — fires 1 hour before event start (configurable via EVENT_REMINDER_HOURS)
    // 1_DAY  — fires 24 hours before event start (only when >25h away at registration)
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TYPE "reminder_type_enum" AS ENUM ('1_HOUR', '1_DAY')
    `);

    // ------------------------------------------------------------------ //
    // event_reminders
    //
    // One row per (registration, type) pair. Created when a registration is
    // confirmed. sent_at is NULL until the ReminderProcessor fires.
    //
    // bullmq_job_id — stores the BullMQ delayed job ID so the job can be
    // removed from the queue when the registration is cancelled.
    // Deterministic job IDs (reminder-<regId>-1h / -1d) mean this column
    // is technically redundant, but storing it makes cancellation explicit
    // and auditable without re-deriving the ID.
    //
    // ON DELETE CASCADE on both FKs — if an event or registration is
    // deleted, the reminder row is cleaned up automatically.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TABLE "event_reminders" (
        "id"               UUID                  NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"         UUID                  NOT NULL,
        "registration_id"  UUID                  NOT NULL,
        "type"             "reminder_type_enum"  NOT NULL,
        "remind_at"        TIMESTAMP             NOT NULL,
        "sent_at"          TIMESTAMP,
        "bullmq_job_id"    VARCHAR(255),
        "created_at"       TIMESTAMP             NOT NULL DEFAULT now(),

        CONSTRAINT "PK_event_reminders"                   PRIMARY KEY ("id"),
        CONSTRAINT "UQ_event_reminders_reg_type"          UNIQUE ("registration_id", "type"),
        CONSTRAINT "FK_event_reminders_event"             FOREIGN KEY ("event_id")
          REFERENCES "events" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_event_reminders_registration"      FOREIGN KEY ("registration_id")
          REFERENCES "registrations" ("id") ON DELETE CASCADE
      )
    `);

    // Index for ReminderProcessor to quickly check whether a reminder has
    // been sent and for BulkCancel on registration cancellation.
    await queryRunner.query(`
      CREATE INDEX "IDX_event_reminders_registration_id"
        ON "event_reminders" ("registration_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_event_reminders_registration_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "event_reminders"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "reminder_type_enum"`);
  }
}
