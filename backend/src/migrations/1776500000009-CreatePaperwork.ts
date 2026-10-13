import { MigrationInterface, QueryRunner } from 'typeorm';

/** Paperwork kits per club, and the signatures each event is chasing. */
export class CreatePaperwork1776500000009 implements MigrationInterface {
  name = 'CreatePaperwork1776500000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "paperwork_kits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "club_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" text,
        "items" jsonb NOT NULL DEFAULT '[]',
        "is_shared" boolean NOT NULL DEFAULT false,
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_paperwork_kits" PRIMARY KEY ("id"),
        CONSTRAINT "FK_paperwork_kits_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_paperwork_kits_club" ON "paperwork_kits" ("club_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "event_paperwork" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "title" character varying(120) NOT NULL,
        "signer" character varying(80) NOT NULL,
        "mandatory" boolean NOT NULL DEFAULT true,
        "status" character varying(20) NOT NULL DEFAULT 'not_started',
        "due_at" TIMESTAMP,
        "assignee_id" uuid,
        "letter_template" text,
        "signed_scan_url" text,
        "notes" text,
        "position" integer NOT NULL DEFAULT 0,
        "signed_at" TIMESTAMP,
        "last_reminded_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_event_paperwork" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_event_paperwork_status" CHECK ("status" IN ('not_started', 'letter_ready', 'submitted', 'signed', 'rejected')),
        CONSTRAINT "FK_event_paperwork_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_event_paperwork_assignee" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_event_paperwork_event" ON "event_paperwork" ("event_id", "position")`,
    );
    // For the reminder sweep over items still waiting on a signature.
    await queryRunner.query(
      `CREATE INDEX "IDX_event_paperwork_open_due" ON "event_paperwork" ("due_at") WHERE "status" <> 'signed'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "event_paperwork"`);
    await queryRunner.query(`DROP TABLE "paperwork_kits"`);
  }
}
