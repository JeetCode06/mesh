import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBrandingToColleges1773900000005 implements MigrationInterface {
  name = 'AddBrandingToColleges1773900000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // Adds two branding columns to the colleges table.
    //
    // primary_color    — hex colour string, e.g. "#1A73E8". Used by the
    //                    Flutter client to theme the college's UI and by
    //                    the certificate generator to colour headers.
    //                    Nullable — falls back to the default app theme.
    //
    // email_from_name  — the "From" display name for transactional emails
    //                    sent by this college's BullMQ email processor,
    //                    e.g. "MIT Pune Events". Nullable — falls back to
    //                    the global MAIL_FROM_NAME env var in EmailService.
    //
    // Both are nullable so existing college rows are unaffected and the
    // application can safely fall back to defaults before a college
    // configures branding.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      ALTER TABLE "colleges"
        ADD COLUMN "primary_color"    VARCHAR(7),
        ADD COLUMN "email_from_name"  VARCHAR(100)
    `);

    // Ensure any existing colleges with a NULL primary_color that somehow
    // gets read as empty string are handled — add a CHECK constraint so
    // the DB rejects invalid hex values at write time.
    // Pattern: NULL (not set) OR exactly "#" followed by 6 hex digits.
    await queryRunner.query(`
      ALTER TABLE "colleges"
        ADD CONSTRAINT "CHK_colleges_primary_color_hex"
          CHECK (
            "primary_color" IS NULL
            OR "primary_color" ~ '^#[0-9A-Fa-f]{6}$'
          )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "colleges"
        DROP CONSTRAINT IF EXISTS "CHK_colleges_primary_color_hex"
    `);
    await queryRunner.query(`
      ALTER TABLE "colleges"
        DROP COLUMN IF EXISTS "primary_color",
        DROP COLUMN IF EXISTS "email_from_name"
    `);
  }
}
