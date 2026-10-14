import { MigrationInterface, QueryRunner } from 'typeorm';

/** Club API keys for the public API, and signed webhooks. */
export class ApiKeysAndWebhooks1776500000014 implements MigrationInterface {
  name = 'ApiKeysAndWebhooks1776500000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "club_api_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "club_id" uuid NOT NULL,
        "name" character varying(80) NOT NULL,
        "prefix" character varying(16) NOT NULL,
        "key_hash" character varying(64) NOT NULL,
        "scopes" text[] NOT NULL DEFAULT '{}',
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "last_used_at" TIMESTAMP,
        "revoked_at" TIMESTAMP,
        CONSTRAINT "PK_club_api_keys" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_club_api_keys_prefix" UNIQUE ("prefix"),
        CONSTRAINT "FK_club_api_keys_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "club_webhooks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "club_id" uuid NOT NULL,
        "url" character varying(500) NOT NULL,
        "events" text[] NOT NULL DEFAULT '{}',
        "secret" character varying(80) NOT NULL,
        "active" boolean NOT NULL DEFAULT true,
        "failures" integer NOT NULL DEFAULT 0,
        "last_status" integer,
        "last_delivery_at" TIMESTAMP,
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_club_webhooks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_club_webhooks_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_club_webhooks_club" ON "club_webhooks" ("club_id") WHERE "active"`,
    );

    await queryRunner.query(`
      CREATE TABLE "webhook_deliveries" (
        "id" uuid NOT NULL,
        "webhook_id" uuid NOT NULL,
        "event" character varying(40) NOT NULL,
        "attempt" integer NOT NULL DEFAULT 1,
        "status_code" integer,
        "ok" boolean NOT NULL DEFAULT false,
        "error" character varying(300),
        "duration_ms" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_webhook_deliveries" PRIMARY KEY ("id", "attempt"),
        CONSTRAINT "FK_webhook_deliveries_hook" FOREIGN KEY ("webhook_id") REFERENCES "club_webhooks"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_webhook_deliveries_hook" ON "webhook_deliveries" ("webhook_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "webhook_deliveries"`);
    await queryRunner.query(`DROP TABLE "club_webhooks"`);
    await queryRunner.query(`DROP TABLE "club_api_keys"`);
  }
}
