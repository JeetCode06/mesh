import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTokenVersionToUsers1773900000009 implements MigrationInterface {
  name = 'AddTokenVersionToUsers1773900000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // token_version
    //
    // The code in auth.service.ts and JwtStrategy already reads and
    // validates token_version (stamped as `tv` in the JWT payload), but
    // the column was never added to the DB. This migration closes that gap.
    //
    // How it works:
    //   - getTokens() stamps the current token_version into every JWT as `tv`
    //   - JwtStrategy validates that payload.tv === user.token_version
    //   - Incrementing token_version (e.g. on password reset or admin revoke)
    //     immediately invalidates all outstanding JWTs for that user — no
    //     need to wait for the 15-minute access token expiry
    //
    // Default 0: all existing users get version 0; their current JWTs
    // (which also carry tv=0) remain valid. No forced re-login.
    //
    // NOT NULL: a NULL version would allow any `tv` value to match, defeating
    // the revocation mechanism.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "token_version"
    `);
  }
}
