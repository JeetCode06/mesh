import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUniqueConstraintToQrCodeHash1774400000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // add unique constraint on qr_code_hash to prevent replay of the same hash
    // Only apply to non-null values (unique allows multiple NULLs, which is correct here)
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_registrations_qr_code_hash_unique"
      ON "registrations" ("qr_code_hash")
      WHERE "qr_code_hash" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_registrations_qr_code_hash_unique"
    `);
  }
}
