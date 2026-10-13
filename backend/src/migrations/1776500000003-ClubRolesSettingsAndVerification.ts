import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * - The club "admin" role becomes "core" (the club's core team).
 * - Members can hold a free-text position (Treasurer, Secretary, …).
 * - Clubs carry an operator-set verified flag and their own settings.
 */
export class ClubRolesSettingsAndVerification1776500000003 implements MigrationInterface {
  name = 'ClubRolesSettingsAndVerification1776500000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."club_memberships_role_enum" RENAME VALUE 'admin' TO 'core'`,
    );
    await queryRunner.query(
      `ALTER TABLE "club_memberships" ADD COLUMN "position" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "clubs" ADD COLUMN "is_verified" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "clubs" ADD COLUMN "settings" jsonb NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "clubs" DROP COLUMN "settings"`);
    await queryRunner.query(`ALTER TABLE "clubs" DROP COLUMN "is_verified"`);
    await queryRunner.query(
      `ALTER TABLE "club_memberships" DROP COLUMN "position"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."club_memberships_role_enum" RENAME VALUE 'core' TO 'admin'`,
    );
  }
}
