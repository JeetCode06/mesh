import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Many colleges on one Mesh. Colleges get a slug, a short name, a place,
 * their email domains (each domain belongs to one college), a verified flag
 * and per-college settings. Buildings and activity-point rules become per
 * college. Existing rows belong to the college already in the database.
 * Event categories become shared by every college, so events can be found
 * by kind across colleges.
 */
export class ManyColleges1776500000018 implements MigrationInterface {
  name = 'ManyColleges1776500000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── colleges ────────────────────────────────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE "colleges"
        ADD COLUMN "slug" character varying(40),
        ADD COLUMN "short_name" character varying(40),
        ADD COLUMN "city" character varying(80),
        ADD COLUMN "state" character varying(80),
        ADD COLUMN "timezone" character varying(64) NOT NULL DEFAULT 'Asia/Kolkata',
        ADD COLUMN "is_verified" boolean NOT NULL DEFAULT false,
        ADD COLUMN "settings" jsonb NOT NULL DEFAULT '{}',
        ADD COLUMN "created_by" uuid`);
    // Existing colleges were set up from config by whoever runs the server.
    await queryRunner.query(`
      UPDATE "colleges" SET
        "slug" = lower(regexp_replace(split_part("domain_suffix", '.', 1), '[^a-z0-9-]', '', 'gi')),
        "short_name" = upper(split_part("domain_suffix", '.', 1)),
        "is_verified" = true`);
    await queryRunner.query(
      `ALTER TABLE "colleges" ALTER COLUMN "slug" SET NOT NULL, ALTER COLUMN "short_name" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "colleges" ADD CONSTRAINT "UQ_colleges_slug" UNIQUE ("slug")`,
    );
    // Two colleges can share a name ("Government Engineering College").
    await queryRunner.query(
      `ALTER TABLE "colleges" DROP CONSTRAINT "UQ_7b65018b827e9fd33d1108afe90"`,
    );
    await queryRunner.query(`
      ALTER TABLE "colleges" ADD CONSTRAINT "FK_colleges_created_by"
        FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL`);

    await queryRunner.query(`
      CREATE TABLE "college_domains" (
        "domain" character varying(253) NOT NULL,
        "college_id" uuid NOT NULL,
        CONSTRAINT "PK_college_domains" PRIMARY KEY ("domain"),
        CONSTRAINT "FK_college_domains_college" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_college_domains_college" ON "college_domains" ("college_id")`,
    );
    await queryRunner.query(`
      INSERT INTO "college_domains" ("domain", "college_id")
        SELECT lower("domain_suffix"), "id" FROM "colleges"
        ON CONFLICT DO NOTHING`);

    // ── buildings and activity-point rules belong to a college ─────────────
    for (const table of ['venue_buildings', 'activity_point_rules']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN "college_id" uuid`,
      );
      await queryRunner.query(`
        UPDATE "${table}" SET "college_id" = (SELECT "id" FROM "colleges" ORDER BY "created_at" LIMIT 1)`);
      await queryRunner.query(`
        ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_college"
          FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE`);
    }
    await queryRunner.query(
      `ALTER TABLE "venue_buildings" DROP CONSTRAINT "UQ_venue_buildings_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "venue_buildings" ADD CONSTRAINT "UQ_venue_buildings_college_name" UNIQUE ("college_id", "name")`,
    );
    await queryRunner.query(
      `ALTER TABLE "activity_point_rules" DROP CONSTRAINT "UQ_4b2e5e3a8a46c66df4ba010601a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "activity_point_rules" ADD CONSTRAINT "UQ_activity_point_rules_college_type" UNIQUE ("college_id", "activity_type")`,
    );

    // ── categories are shared ───────────────────────────────────────────────
    await queryRunner.query(`UPDATE "categories" SET "college_id" = NULL`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_categories_shared_name" ON "categories" (lower("name")) WHERE "college_id" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_categories_shared_name"`);
    await queryRunner.query(`
      UPDATE "categories" SET "college_id" = (SELECT "id" FROM "colleges" ORDER BY "created_at" LIMIT 1)`);
    await queryRunner.query(
      `ALTER TABLE "activity_point_rules" DROP CONSTRAINT "UQ_activity_point_rules_college_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "activity_point_rules" ADD CONSTRAINT "UQ_4b2e5e3a8a46c66df4ba010601a" UNIQUE ("activity_type")`,
    );
    await queryRunner.query(
      `ALTER TABLE "venue_buildings" DROP CONSTRAINT "UQ_venue_buildings_college_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "venue_buildings" ADD CONSTRAINT "UQ_venue_buildings_name" UNIQUE ("name")`,
    );
    for (const table of ['venue_buildings', 'activity_point_rules']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "college_id"`,
      );
    }
    await queryRunner.query(`DROP TABLE "college_domains"`);
    await queryRunner.query(
      `ALTER TABLE "colleges" DROP CONSTRAINT "FK_colleges_created_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "colleges" ADD CONSTRAINT "UQ_7b65018b827e9fd33d1108afe90" UNIQUE ("name")`,
    );
    await queryRunner.query(
      `ALTER TABLE "colleges" DROP CONSTRAINT "UQ_colleges_slug"`,
    );
    await queryRunner.query(`
      ALTER TABLE "colleges"
        DROP COLUMN "slug", DROP COLUMN "short_name", DROP COLUMN "city",
        DROP COLUMN "state", DROP COLUMN "timezone", DROP COLUMN "is_verified",
        DROP COLUMN "settings", DROP COLUMN "created_by"`);
  }
}
