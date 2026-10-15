import { MigrationInterface, QueryRunner } from 'typeorm';

/** Mesh is web-only; the phone push token column is no longer used. */
export class DropPhonePushTokens1776500000015 implements MigrationInterface {
  name = 'DropPhonePushTokens1776500000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN IF EXISTS "fcm_token"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "fcm_token" character varying`,
    );
  }
}
