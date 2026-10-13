import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * v65 migration — consolidates all pending schema changes:
 *
 * H7  — clubs: drop global unique on name, add composite unique (name, college_id)
 * H8  — categories: drop global unique on name, add composite unique (name, college_id)
 * H9  — club_follows: add unique (club_id, user_id)
 * H11 — guest_registrations: add unique (event_id, email)
 * L10 — password_reset_tokens: add index on token column
 * M3  — activity_point_rules: add deleted_at column for soft delete
 */
export class V65SchemaFixes1775900000001 implements MigrationInterface {
  name = 'V65SchemaFixes1775900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── H7: clubs — replace global unique with composite ──────────────
    // Find and drop existing unique constraint on clubs.name
    // (constraint name may vary — use information_schema lookup)
    await queryRunner.query(`
      DO $$
      DECLARE cname text;
      BEGIN
        SELECT constraint_name INTO cname
          FROM information_schema.table_constraints
         WHERE table_name = 'clubs'
           AND constraint_type = 'UNIQUE'
           AND constraint_name IN (
             SELECT constraint_name FROM information_schema.constraint_column_usage
              WHERE table_name = 'clubs' AND column_name = 'name'
           )
         LIMIT 1;
        IF cname IS NOT NULL THEN
          EXECUTE 'ALTER TABLE clubs DROP CONSTRAINT ' || quote_ident(cname);
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      ALTER TABLE clubs ADD CONSTRAINT "UQ_clubs_name_college"
        UNIQUE ("name", "college_id")
    `);

    // ── H8: categories — replace global unique with composite ─────────
    await queryRunner.query(`
      DO $$
      DECLARE cname text;
      BEGIN
        SELECT constraint_name INTO cname
          FROM information_schema.table_constraints
         WHERE table_name = 'categories'
           AND constraint_type = 'UNIQUE'
           AND constraint_name IN (
             SELECT constraint_name FROM information_schema.constraint_column_usage
              WHERE table_name = 'categories' AND column_name = 'name'
           )
         LIMIT 1;
        IF cname IS NOT NULL THEN
          EXECUTE 'ALTER TABLE categories DROP CONSTRAINT ' || quote_ident(cname);
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      ALTER TABLE categories ADD CONSTRAINT "UQ_categories_name_college"
        UNIQUE ("name", "college_id")
    `);

    // ── H9: club_follows — unique (club_id, user_id) ─────────────────
    // Deduplicate first in case any exist
    await queryRunner.query(`
      DELETE FROM club_follows a USING club_follows b
       WHERE a.id > b.id
         AND a.club_id = b.club_id
         AND a.user_id = b.user_id
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conrelid = 'club_follows'::regclass
             AND contype = 'u'
             AND conkey @> ARRAY[
               (SELECT attnum FROM pg_attribute WHERE attrelid = 'club_follows'::regclass AND attname = 'club_id'),
               (SELECT attnum FROM pg_attribute WHERE attrelid = 'club_follows'::regclass AND attname = 'user_id')
             ]
        ) THEN
          ALTER TABLE club_follows ADD CONSTRAINT "UQ_club_follows_club_user"
            UNIQUE ("club_id", "user_id");
        END IF;
      END $$;
    `);

    // ── H11: guest_registrations — unique (event_id, email) ──────────
    await queryRunner.query(`
      DELETE FROM guest_registrations a USING guest_registrations b
       WHERE a.id > b.id
         AND a.event_id = b.event_id
         AND a.email = b.email
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conrelid = 'guest_registrations'::regclass
             AND contype = 'u'
             AND conkey @> ARRAY[
               (SELECT attnum FROM pg_attribute WHERE attrelid = 'guest_registrations'::regclass AND attname = 'event_id'),
               (SELECT attnum FROM pg_attribute WHERE attrelid = 'guest_registrations'::regclass AND attname = 'email')
             ]
        ) THEN
          ALTER TABLE guest_registrations ADD CONSTRAINT "UQ_guest_reg_event_email"
            UNIQUE ("event_id", "email");
        END IF;
      END $$;
    `);

    // ── L10: password_reset_tokens — index on token ──────────────────
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_password_reset_tokens_token"
        ON password_reset_tokens ("token")
    `);

    // ── M3: activity_point_rules — add deleted_at for soft delete ────
    await queryRunner.query(`
      ALTER TABLE activity_point_rules
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ DEFAULT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // M3: remove deleted_at
    await queryRunner.query(`
      ALTER TABLE activity_point_rules DROP COLUMN IF EXISTS "deleted_at"
    `);

    // L10: drop index
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_password_reset_tokens_token"
    `);

    // H11: drop guest_registrations unique
    await queryRunner.query(`
      ALTER TABLE guest_registrations DROP CONSTRAINT IF EXISTS "UQ_guest_reg_event_email"
    `);

    // H9: drop club_follows unique
    await queryRunner.query(`
      ALTER TABLE club_follows DROP CONSTRAINT IF EXISTS "UQ_club_follows_club_user"
    `);

    // H8: drop composite, restore global unique on categories.name
    await queryRunner.query(`
      ALTER TABLE categories DROP CONSTRAINT IF EXISTS "UQ_categories_name_college"
    `);
    await queryRunner.query(`
      ALTER TABLE categories ADD CONSTRAINT "UQ_categories_name" UNIQUE ("name")
    `);

    // H7: drop composite, restore global unique on clubs.name
    await queryRunner.query(`
      ALTER TABLE clubs DROP CONSTRAINT IF EXISTS "UQ_clubs_name_college"
    `);
    await queryRunner.query(`
      ALTER TABLE clubs ADD CONSTRAINT "UQ_clubs_name" UNIQUE ("name")
    `);
  }
}
