import { MigrationInterface, QueryRunner } from 'typeorm';

/** Accounts created with Google sign-in have no password. */
export class AllowPasswordlessAccounts1776500000002 implements MigrationInterface {
  name = 'AllowPasswordlessAccounts1776500000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Give passwordless accounts an unusable hash so the constraint holds.
    await queryRunner.query(
      `UPDATE "users" SET "password" = '!' WHERE "password" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password" SET NOT NULL`,
    );
  }
}
