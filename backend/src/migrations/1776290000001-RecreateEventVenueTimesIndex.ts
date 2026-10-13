import { MigrationInterface, QueryRunner } from 'typeorm';

// Recreate idx_events_venue_times index that was dropped
// This index improves query performance for finding events by venue and time ranges
export class RecreateEventVenueTimesIndex1776290000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Drop if exists (in case it was partially created)
    await queryRunner.query(`DROP INDEX IF EXISTS idx_events_venue_times`);

    // Create the index with soft-delete aware filter
    await queryRunner.query(`
      CREATE INDEX idx_events_venue_times
        ON events (venue, start_time, end_time)
        WHERE deleted_at IS NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_events_venue_times`);
  }
}
