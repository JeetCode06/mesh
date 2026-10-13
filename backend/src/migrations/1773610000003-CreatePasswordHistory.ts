import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * this file was completely empty — the password_history table
 * was never created in the DB. Password reuse prevention (S.10) is
 * non-functional without this table.
 *
 * Schema mirrors the PasswordHistory entity:
 *   id           — UUID primary key
 *   user_id      — FK → users(id) ON DELETE CASCADE, indexed
 *   password_hash — bcrypt hash of a previously used password
 *   created_at   — timestamp, set on insert
 *
 * The service keeps the last 3 hashes per user and rejects any new
 * password that matches any of them.
 */
export class CreatePasswordHistory1773610000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "password_history" (
        "id"            uuid              NOT NULL DEFAULT gen_random_uuid(),
        "user_id"       uuid              NOT NULL,
        "password_hash" character varying NOT NULL,
        "created_at"    TIMESTAMP         NOT NULL DEFAULT now(),
        CONSTRAINT "PK_password_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_password_history_user"
          FOREIGN KEY ("user_id")
          REFERENCES "users" ("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_password_history_user_id"
      ON "password_history" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_password_history_user_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "password_history"`);
  }
}
