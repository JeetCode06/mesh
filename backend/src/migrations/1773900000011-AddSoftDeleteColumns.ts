import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSoftDeleteColumns1773900000011 implements MigrationInterface {
  name = 'AddSoftDeleteColumns1773900000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // Adds soft-delete (deleted_at TIMESTAMP nullable) to three tables
    // that currently hard-delete rows:
    //
    //   clubs         — hard deleting a club orphans all its events and
    //                   memberships in audit logs. Soft delete preserves
    //                   the foreign key trail.
    //   categories    — category IDs are stored on event rows at creation
    //                   time; hard deleting breaks historical event data.
    //   announcements — needed for audit log integrity and NAAC reporting.
    //
    // club_memberships already has deleted_at (added in an earlier session).
    //
    // TypeORM's @DeleteDateColumn automatically:
    //   - Sets deleted_at = NOW() on softDelete()
    //   - Adds WHERE deleted_at IS NULL to every find/findOne query
    //   - Excludes soft-deleted rows from relations
    //
    // All three columns are nullable (NULL = not deleted) so existing rows
    // are unaffected with no backfill required.
    // ------------------------------------------------------------------ //

    await queryRunner.query(`
      ALTER TABLE "clubs"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP
    `);

    await queryRunner.query(`
      ALTER TABLE "categories"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP
    `);

    await queryRunner.query(`
      ALTER TABLE "announcements"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP
    `);

    // Partial indexes on deleted_at IS NULL — speeds up the implicit
    // WHERE deleted_at IS NULL that TypeORM appends to every query on
    // these tables after soft delete is enabled.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_clubs_deleted_at"
        ON "clubs" ("deleted_at")
        WHERE "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_categories_deleted_at"
        ON "categories" ("deleted_at")
        WHERE "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_announcements_deleted_at"
        ON "announcements" ("deleted_at")
        WHERE "deleted_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_announcements_deleted_at"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_categories_deleted_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_clubs_deleted_at"`);
    await queryRunner.query(
      `ALTER TABLE "announcements" DROP COLUMN IF EXISTS "deleted_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories"    DROP COLUMN IF EXISTS "deleted_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "clubs"         DROP COLUMN IF EXISTS "deleted_at"`,
    );
  }
}
