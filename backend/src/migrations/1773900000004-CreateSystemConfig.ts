import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSystemConfig1773900000004 implements MigrationInterface {
  name = 'CreateSystemConfig1773900000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // system_config
    //
    // Global key/value store for platform-level settings that are
    // currently hardcoded in app.controller.ts:
    //
    //   maintenance_mode  — "true" | "false"
    //   min_app_version   — semver string e.g. "1.0.0"
    //
    // SystemConfigModule reads these on first access and caches
    // them in-memory with a short TTL so every request is not a DB round
    // trip. SUPERADMIN can update values via the platform API; the cache
    // is invalidated on write.
    //
    // key is the PRIMARY KEY — no surrogate id needed; we always fetch
    // by key. value is TEXT (not JSONB) so the caller decides how to
    // parse it — keeps the service simple and avoids Postgres casting
    // issues when value is a plain string like "false".
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      CREATE TABLE "system_config" (
        "key"         VARCHAR(100)  NOT NULL,
        "value"       TEXT          NOT NULL,
        "updated_at"  TIMESTAMP     NOT NULL DEFAULT now(),

        CONSTRAINT "PK_system_config" PRIMARY KEY ("key")
      )
    `);

    // ------------------------------------------------------------------ //
    // Seed the two keys that replace hardcoded values in app.controller.ts.
    // Both are safe to change at runtime via the platform API once
    // SystemConfigModule is wired.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      INSERT INTO "system_config" ("key", "value")
      VALUES
        ('maintenance_mode',  'false'),
        ('min_app_version',   '1.0.0')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "system_config"`);
  }
}
