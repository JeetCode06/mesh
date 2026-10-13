import { MigrationInterface, QueryRunner } from 'typeorm';

/** People can report an event; operators review the reports. */
export class CreateEventReports1776500000008 implements MigrationInterface {
  name = 'CreateEventReports1776500000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "event_reports" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "reporter_id" uuid NOT NULL,
        "reason" text NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "resolved_at" TIMESTAMP,
        "resolved_by" uuid,
        CONSTRAINT "PK_event_reports" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_event_reports_once" UNIQUE ("event_id", "reporter_id"),
        CONSTRAINT "FK_event_reports_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_event_reports_reporter" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_event_reports_open" ON "event_reports" ("created_at") WHERE "resolved_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "event_reports"`);
  }
}
