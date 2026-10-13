import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEventVenueTimesIndex1773314020111 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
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
