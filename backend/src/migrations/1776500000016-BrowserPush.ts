import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Browsers registered for push notifications. Also drops notification_logs,
 * which nothing writes to; the inbox is the record of what people were told.
 */
export class BrowserPush1776500000016 implements MigrationInterface {
  name = 'BrowserPush1776500000016';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "push_subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "endpoint" text NOT NULL,
        "p256dh" character varying(200) NOT NULL,
        "auth" character varying(100) NOT NULL,
        "user_agent" character varying(300),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_push_subscriptions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_push_subscriptions_endpoint" UNIQUE ("endpoint"),
        CONSTRAINT "FK_push_subscriptions_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_push_subscriptions_user" ON "push_subscriptions" ("user_id")`,
    );

    await queryRunner.query(`DROP TABLE IF EXISTS "notification_logs"`);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "notification_logs_status_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "notification_logs_status_enum" AS ENUM ('PENDING', 'SUCCESS', 'FAILED', 'ERROR')`,
    );
    await queryRunner.query(`
      CREATE TABLE "notification_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "notification_id" character varying(50) NOT NULL UNIQUE,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "template" character varying(50) NOT NULL,
        "channels" text NOT NULL,
        "status" "notification_logs_status_enum" NOT NULL DEFAULT 'PENDING',
        "data" jsonb,
        "metadata" jsonb,
        "error_message" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY ("id")
      )`);
    await queryRunner.query(`DROP TABLE "push_subscriptions"`);
  }
}
