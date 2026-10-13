import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddQrSaltToRegistrations1774400000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // add qr_salt to randomize the QR hash generation
    // This prevents a static screenshot from being valid indefinitely
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await queryRunner.query(`
      ALTER TABLE "registrations"
      ADD COLUMN "qr_salt" VARCHAR(32) UNIQUE
    `);

    // Populate qr_salt for existing registrations with non-null qr_code_hash
    await queryRunner.query(`
      UPDATE "registrations"
      SET "qr_salt" = ENCODE(gen_random_bytes(16), 'hex')
      WHERE "qr_code_hash" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "registrations"
      DROP COLUMN IF EXISTS "qr_salt"
    `);
  }
}
