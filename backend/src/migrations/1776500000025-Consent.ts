import { MigrationInterface, QueryRunner } from 'typeorm';

/** Which version of the terms and privacy policy each person agreed to, and when. */
export class Consent1776500000025 implements MigrationInterface {
  name = 'Consent1776500000025';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD "terms_version" character varying(20),
        ADD "terms_accepted_at" TIMESTAMP`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN "terms_accepted_at",
        DROP COLUMN "terms_version"`);
  }
}
