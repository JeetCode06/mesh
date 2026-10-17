import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Showcase pages. Achievements now say which club they are credited to
 * (shown on its page) apart from the club that awarded them, and can be
 * added by hand with a description and proof. Clubs get a page made of
 * blocks they arrange themselves.
 */
export class Showcase1776500000023 implements MigrationInterface {
  name = 'Showcase1776500000023';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "achievements" ADD "awarded_by_club_id" uuid`,
    );
    // Competition awards so far were stored against the host club.
    await queryRunner.query(
      `UPDATE "achievements" SET "awarded_by_club_id" = "club_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "achievements" ALTER COLUMN "club_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `UPDATE "achievements" SET "club_id" = NULL WHERE "event_id" IS NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "achievements"
        ADD "event_name" character varying(150),
        ADD "description" text,
        ADD "proof_url" character varying(500),
        ADD "created_by" uuid,
        ADD CONSTRAINT "FK_achievements_awarded_by" FOREIGN KEY ("awarded_by_club_id") REFERENCES "clubs"("id") ON DELETE SET NULL,
        ADD CONSTRAINT "FK_achievements_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL`);
    await queryRunner.query(
      `CREATE INDEX "IDX_achievements_club" ON "achievements" ("club_id")`,
    );

    await queryRunner.query(`ALTER TABLE "clubs" ADD "page" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "clubs" DROP COLUMN "page"`);
    await queryRunner.query(`DROP INDEX "IDX_achievements_club"`);
    await queryRunner.query(`
      ALTER TABLE "achievements"
        DROP CONSTRAINT "FK_achievements_created_by",
        DROP CONSTRAINT "FK_achievements_awarded_by",
        DROP COLUMN "created_by",
        DROP COLUMN "proof_url",
        DROP COLUMN "description",
        DROP COLUMN "event_name"`);
    await queryRunner.query(
      `UPDATE "achievements" SET "club_id" = COALESCE("club_id", "awarded_by_club_id")`,
    );
    await queryRunner.query(
      `DELETE FROM "achievements" WHERE "club_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "achievements" ALTER COLUMN "club_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "achievements" DROP COLUMN "awarded_by_club_id"`,
    );
  }
}
