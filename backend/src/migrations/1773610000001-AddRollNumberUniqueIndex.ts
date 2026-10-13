import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * this file was completely empty — the partial unique index
 * on users.roll_number was never created in the DB.
 *
 * Creates a partial unique index on users.roll_number where roll_number IS NOT NULL.
 * This allows multiple rows with roll_number = NULL (students pending verification)
 * while enforcing uniqueness among rows that actually have a roll number assigned.
 */
export class AddRollNumberUniqueIndex1773610000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_users_roll_number_unique"
      ON "users" ("roll_number")
      WHERE "roll_number" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_users_roll_number_unique"
    `);
  }
}
