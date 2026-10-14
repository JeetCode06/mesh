import { MigrationInterface, QueryRunner } from 'typeorm';

/** Clubs can run events together. */
export class EventCohosts1776500000012 implements MigrationInterface {
  name = 'EventCohosts1776500000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "event_cohosts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "club_id" uuid NOT NULL,
        "status" character varying(10) NOT NULL DEFAULT 'invited',
        "invited_by" uuid,
        "responded_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_event_cohosts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_event_cohosts_pair" UNIQUE ("event_id", "club_id"),
        CONSTRAINT "CHK_event_cohosts_status" CHECK ("status" IN ('invited', 'accepted')),
        CONSTRAINT "FK_event_cohosts_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_event_cohosts_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_event_cohosts_club" ON "event_cohosts" ("club_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "event_cohosts"`);
  }
}
