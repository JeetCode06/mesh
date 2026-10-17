import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fests: a named run of events (a techfest, a cultural fest, a sports meet),
 * hosted by one club with partner clubs from any college. Events point to
 * the fest they're part of.
 */
export class Fests1776500000021 implements MigrationInterface {
  name = 'Fests1776500000021';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "fests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "college_id" uuid NOT NULL,
        "host_club_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "tagline" character varying(200),
        "description" text,
        "starts_on" date NOT NULL,
        "ends_on" date NOT NULL,
        "banner_url" character varying(500),
        "status" character varying(10) NOT NULL DEFAULT 'draft',
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_fests" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_fests_dates" CHECK ("ends_on" >= "starts_on"),
        CONSTRAINT "FK_fests_college" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_fests_host_club" FOREIGN KEY ("host_club_id") REFERENCES "clubs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_fests_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_fests_dates" ON "fests" ("starts_on", "ends_on")`,
    );

    await queryRunner.query(`
      CREATE TABLE "fest_clubs" (
        "fest_id" uuid NOT NULL,
        "club_id" uuid NOT NULL,
        "status" character varying(10) NOT NULL DEFAULT 'invited',
        "invited_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_fest_clubs" PRIMARY KEY ("fest_id", "club_id"),
        CONSTRAINT "FK_fest_clubs_fest" FOREIGN KEY ("fest_id") REFERENCES "fests"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_fest_clubs_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`ALTER TABLE "events" ADD COLUMN "fest_id" uuid`);
    await queryRunner.query(`
      ALTER TABLE "events" ADD CONSTRAINT "FK_events_fest"
        FOREIGN KEY ("fest_id") REFERENCES "fests"("id") ON DELETE SET NULL`);
    await queryRunner.query(
      `CREATE INDEX "IDX_events_fest" ON "events" ("fest_id") WHERE "fest_id" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_events_fest"`);
    await queryRunner.query(
      `ALTER TABLE "events" DROP CONSTRAINT "FK_events_fest"`,
    );
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "fest_id"`);
    await queryRunner.query(`DROP TABLE "fest_clubs"`);
    await queryRunner.query(`DROP TABLE "fests"`);
  }
}
