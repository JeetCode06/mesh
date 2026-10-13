import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTotpSecrets1773700000001 implements MigrationInterface {
  name = 'CreateTotpSecrets1773700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "totp_secrets" (
        "id"           uuid                        NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"      uuid                        NOT NULL,
        "secret"       character varying(64)       NOT NULL,
        "is_enabled"   boolean                     NOT NULL DEFAULT false,
        "backup_codes" jsonb                       NOT NULL DEFAULT '[]',
        "created_at"   TIMESTAMP                   NOT NULL DEFAULT now(),
        "updated_at"   TIMESTAMP                   NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_totp_secrets_user_id"  UNIQUE ("user_id"),
        CONSTRAINT "PK_totp_secrets"          PRIMARY KEY ("id"),
        CONSTRAINT "FK_totp_secrets_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "totp_secrets"`);
  }
}
