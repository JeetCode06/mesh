import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Atomic counter for registration capacity
 *
 * Add a denormalized `registered_count` column to events table to enable
 * atomic, single-statement capacity checks via CTE-based INSERT.
 *
 * This replaces the current inefficient count(*) approach with a fast
 * counter that's atomically incremented on registration creation and
 * decremented on cancellation/refund.
 */
export class AddRegisteredCountToEvents1776234000001 implements MigrationInterface {
  name = 'AddRegisteredCountToEvents1776234000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add registered_count column with default 0
    await queryRunner.query(`
      ALTER TABLE "events"
      ADD COLUMN "registered_count" integer NOT NULL DEFAULT 0
    `);

    // Backfill: count actual CONFIRMED or PENDING_VERIFICATION registrations per event
    await queryRunner.query(`
      UPDATE "events" e
      SET "registered_count" = (
        SELECT COUNT(*)
        FROM "registrations" r
        WHERE r."event_id" = e."id"
          AND r."status" IN ('confirmed', 'pending_verification')
      )
    `);

    // Create index on registered_count for query planning (optional but helps queries)
    await queryRunner.query(`
      CREATE INDEX "IDX_events_registered_count" ON "events" ("registered_count")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop index
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_events_registered_count"
    `);

    // Drop column
    await queryRunner.query(`
      ALTER TABLE "events"
      DROP COLUMN "registered_count"
    `);
  }
}
