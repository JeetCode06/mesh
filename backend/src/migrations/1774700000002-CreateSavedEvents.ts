// src/migrations/1774700000002-CreateSavedEvents.ts

import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSavedEvents1774700000002 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "saved_events" (
        "id"         uuid      NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"   uuid      NOT NULL,
        "user_id"    uuid      NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_saved_events"            PRIMARY KEY ("id"),
        CONSTRAINT "UQ_saved_events_event_user" UNIQUE ("event_id", "user_id"),
        CONSTRAINT "FK_saved_events_event"
          FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_saved_events_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Index on user_id for GET /events/saved (lookup by user)
    await queryRunner.query(
      `CREATE INDEX "IDX_saved_events_user_id" ON "saved_events" ("user_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_saved_events_user_id"`);
    await queryRunner.query(`DROP TABLE "saved_events"`);
  }
}
