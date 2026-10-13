import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpgradeUsersRoleEnum1774400000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Step 1: create new enum with uppercase values and SUPERADMIN
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum_new" AS ENUM('STUDENT', 'GUEST', 'ADMIN', 'FACULTY_ADVISOR', 'SUPERADMIN')`,
    );

    // Step 3: create a temporary column with the new type and convert values
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "role_new" "public"."users_role_enum_new"`,
    );

    // Step 4: copy data with case conversion
    await queryRunner.query(
      `UPDATE "users" SET "role_new" = UPPER("role"::text)::users_role_enum_new`,
    );

    // Step 5: drop old column and rename new one
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`);
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "role_new" TO "role"`,
    );

    // Step 6: set default value and NOT NULL constraint
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'GUEST'::users_role_enum_new`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET NOT NULL`,
    );

    // Step 7: drop old enum
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);

    // Step 8: rename new enum to the original name
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum_new" RENAME TO "users_role_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Reverse: convert back to lowercase
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum_old" AS ENUM('student', 'guest', 'faculty_advisor', 'admin')`,
    );

    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "role_old" "public"."users_role_enum_old"`,
    );

    // Convert SUPERADMIN to ADMIN (downgrade, since old enum doesn't have SUPERADMIN)
    await queryRunner.query(`
      UPDATE "users"
      SET "role_old" = CASE
        WHEN "role"::text = 'SUPERADMIN' THEN 'admin'::users_role_enum_old
        ELSE LOWER("role"::text)::users_role_enum_old
      END
    `);

    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`);
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "role_old" TO "role"`,
    );

    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'guest'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" SET NOT NULL`,
    );

    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum_old" RENAME TO "users_role_enum"`,
    );
  }
}
