import { MigrationInterface, QueryRunner } from 'typeorm';

/** Forms, paperwork kits, certificate designs and event formats clubs share. */
export class TemplateLibrary1776500000013 implements MigrationInterface {
  name = 'TemplateLibrary1776500000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "library_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "kind" character varying(20) NOT NULL,
        "club_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" character varying(500),
        "content" jsonb NOT NULL,
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_library_templates" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_library_kind" CHECK ("kind" IN ('form', 'paperwork_kit', 'certificate', 'event_format')),
        CONSTRAINT "FK_library_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_library_kind" ON "library_templates" ("kind", "created_at")`,
    );
    // Which clubs used a template, so the library can say "used by N clubs".
    await queryRunner.query(`
      CREATE TABLE "library_uses" (
        "template_id" uuid NOT NULL,
        "club_id" uuid NOT NULL,
        "used_by" uuid,
        "used_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_library_uses" PRIMARY KEY ("template_id", "club_id"),
        CONSTRAINT "FK_library_uses_template" FOREIGN KEY ("template_id") REFERENCES "library_templates"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_library_uses_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "library_uses"`);
    await queryRunner.query(`DROP TABLE "library_templates"`);
  }
}
