import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * creates the webhook_billing_events table used by
 * BillingService.handleSubscriptionEvent() to deduplicate Razorpay webhook
 * retries (INSERT … ON CONFLICT DO NOTHING RETURNING id).
 *
 * Without this table the server throws on the first subscription webhook
 * because the INSERT query references a non-existent table.
 */
export class CreateWebhookBillingEvents1773610000004 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "webhook_billing_events" (
        "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
        "event_id"     character varying        NOT NULL,
        "event_type"   character varying,
        "processed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_webhook_billing_events" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_webhook_billing_event_id"  UNIQUE ("event_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "webhook_billing_events"`);
  }
}
