import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mesh has no administrator roles and no paid plans:
 *  - billing tables are dropped;
 *  - faculty advisor assignments are dropped;
 *  - point claims record the club lead who reviewed them;
 *  - every account becomes STUDENT or GUEST.
 */
export class RemoveAdminRolesAndBilling1776500000001 implements MigrationInterface {
  name = 'RemoveAdminRolesAndBilling1776500000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "college_features"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "college_subscriptions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "subscription_plans"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "webhook_billing_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "faculty_advisors"`);

    // Point claims: reviewed by a club lead, at the rule's value.
    await queryRunner.query(
      `ALTER TABLE "point_disputes" RENAME COLUMN "faculty_advisor_id" TO "reviewed_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP COLUMN "override_points"`,
    );

    // Roles: STUDENT and GUEST only.
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum_new" AS ENUM('STUDENT', 'GUEST')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."users_role_enum_new"
         USING (CASE WHEN "role"::text = 'GUEST' THEN 'GUEST' ELSE 'STUDENT' END)::"public"."users_role_enum_new"`,
    );
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum_new" RENAME TO "users_role_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'GUEST'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum_old" AS ENUM('STUDENT', 'GUEST', 'ADMIN', 'FACULTY_ADVISOR', 'SUPERADMIN')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."users_role_enum_old"
         USING "role"::text::"public"."users_role_enum_old"`,
    );
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum_old" RENAME TO "users_role_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'GUEST'`,
    );

    await queryRunner.query(
      `ALTER TABLE "point_disputes" ADD COLUMN "override_points" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "point_disputes" RENAME COLUMN "reviewed_by" TO "faculty_advisor_id"`,
    );

    // Billing and faculty-advisor tables are not recreated; restore them
    // from the earlier migrations if this is ever rolled back for real.
  }
}
