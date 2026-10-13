import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Photo Gallery
 *
 * Creates:
 *   - event_photos table
 *     - s3_key            — full-resolution image (private S3 object)
 *     - thumbnail_s3_key  — 400px-wide thumbnail, nullable (generated on upload via Sharp)
 *   - 2 supporting indexes
 *
 * uploaded_by uses ON DELETE SET NULL — deleting a user preserves the photos
 * they uploaded (they belong to the event, not the person).
 */
export class CreateEventPhotos1773960000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "event_photos" (
        "id"                UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"          UUID          NOT NULL,
        "uploaded_by"       UUID,
        "s3_key"            VARCHAR(500)  NOT NULL,
        "thumbnail_s3_key"  VARCHAR(500),
        "caption"           TEXT,
        "taken_at"          TIMESTAMP,
        "created_at"        TIMESTAMP     NOT NULL DEFAULT now(),
        CONSTRAINT "PK_event_photos"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_event_photos_event"
          FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_event_photos_uploaded_by"
          FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_event_photos_event_id"
        ON "event_photos" ("event_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_event_photos_uploaded_by"
        ON "event_photos" ("uploaded_by")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_event_photos_uploaded_by"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_event_photos_event_id"`);
    await queryRunner.query(`DROP TABLE  IF EXISTS "event_photos"`);
  }
}
