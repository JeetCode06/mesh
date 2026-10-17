import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Who can come to an event: its own college (the default, and what every
 * existing event meant), chosen colleges too, or every college on Mesh.
 */
export class EventAudience1776500000020 implements MigrationInterface {
  name = 'EventAudience1776500000020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "events"
        ADD COLUMN "audience" character varying(10) NOT NULL DEFAULT 'college',
        ADD COLUMN "audience_college_ids" uuid[] NOT NULL DEFAULT '{}'`);
    await queryRunner.query(
      `CREATE INDEX "IDX_events_audience_open" ON "events" ("start_time") WHERE "audience" = 'open'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_events_audience_open"`);
    await queryRunner.query(`
      ALTER TABLE "events"
        DROP COLUMN "audience",
        DROP COLUMN "audience_college_ids"`);
  }
}
