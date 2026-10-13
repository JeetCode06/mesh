import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Richer events:
 *  - online events with a meeting link, organiser contacts, visibility;
 *  - registration forms and organiser approval of registrations;
 *  - venues (buildings and rooms) from the college config.
 */
export class EventDetailsVenuesAndForms1776500000005 implements MigrationInterface {
  name = 'EventDetailsVenuesAndForms1776500000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "venue_buildings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(100) NOT NULL,
        "deleted_at" TIMESTAMP,
        CONSTRAINT "PK_venue_buildings" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_venue_buildings_name" UNIQUE ("name")
      )`);
    await queryRunner.query(`
      CREATE TABLE "venue_rooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "building_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "capacity" integer,
        "deleted_at" TIMESTAMP,
        CONSTRAINT "PK_venue_rooms" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_venue_rooms_building_name" UNIQUE ("building_id", "name"),
        CONSTRAINT "FK_venue_rooms_building" FOREIGN KEY ("building_id") REFERENCES "venue_buildings"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      ALTER TABLE "events"
        ADD COLUMN "venue_room_id" uuid,
        ADD COLUMN "is_online" boolean NOT NULL DEFAULT false,
        ADD COLUMN "meeting_link" character varying(2000),
        ADD COLUMN "contacts" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN "visibility" character varying(20) NOT NULL DEFAULT 'public',
        ADD COLUMN "registration_form" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN "requires_approval" boolean NOT NULL DEFAULT false,
        ADD CONSTRAINT "FK_events_venue_room" FOREIGN KEY ("venue_room_id") REFERENCES "venue_rooms"("id") ON DELETE SET NULL,
        ADD CONSTRAINT "CHK_events_visibility" CHECK ("visibility" IN ('public', 'members', 'link'))`);
    await queryRunner.query(
      `CREATE INDEX "IDX_events_venue_room_time" ON "events" ("venue_room_id", "start_time", "end_time") WHERE "venue_room_id" IS NOT NULL`,
    );

    await queryRunner.query(`
      ALTER TABLE "registrations"
        ADD COLUMN "answers" jsonb,
        ADD COLUMN "form_snapshot" jsonb,
        ADD COLUMN "reviewed_at" TIMESTAMP`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "registrations"
        DROP COLUMN "reviewed_at",
        DROP COLUMN "form_snapshot",
        DROP COLUMN "answers"`);
    await queryRunner.query(`DROP INDEX "IDX_events_venue_room_time"`);
    await queryRunner.query(`
      ALTER TABLE "events"
        DROP CONSTRAINT "CHK_events_visibility",
        DROP CONSTRAINT "FK_events_venue_room",
        DROP COLUMN "requires_approval",
        DROP COLUMN "registration_form",
        DROP COLUMN "visibility",
        DROP COLUMN "contacts",
        DROP COLUMN "meeting_link",
        DROP COLUMN "is_online",
        DROP COLUMN "venue_room_id"`);
    await queryRunner.query(`DROP TABLE "venue_rooms"`);
    await queryRunner.query(`DROP TABLE "venue_buildings"`);
  }
}
