import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Razorpay payments go through Checkout against an order on the
 * registration; the payment-link table it replaced goes. A Razorpay payment
 * id is recorded once, whether the browser or the webhook reports it first.
 * Also adds the refund id the code has always written but no migration made.
 */
export class RazorpayCheckoutOnly1776500000017 implements MigrationInterface {
  name = 'RazorpayCheckoutOnly1776500000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "upi_transactions"`);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "upi_transactions_status_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "UQ_transactions_gateway_txn_id" UNIQUE ("gateway_txn_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "razorpay_refund_id" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "UQ_transactions_razorpay_refund_id" UNIQUE ("razorpay_refund_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "razorpay_refund_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "UQ_transactions_gateway_txn_id"`,
    );
    await queryRunner.query(
      `CREATE TYPE "upi_transactions_status_enum" AS ENUM ('INITIATED', 'PENDING', 'CONFIRMED', 'FAILED', 'EXPIRED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "upi_transactions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "registration_id" uuid NOT NULL REFERENCES "registrations"("id") ON DELETE CASCADE,
        "amount" numeric(10,2) NOT NULL,
        "razorpay_order_id" character varying(100),
        "razorpay_payment_id" character varying(100),
        "upi_address" character varying(500),
        "vpa" character varying(500),
        "status" "upi_transactions_status_enum" NOT NULL DEFAULT 'INITIATED',
        "manual_confirmation_attempts" integer NOT NULL DEFAULT 0,
        "confirmed_at" TIMESTAMP,
        "expires_at" TIMESTAMP,
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY ("id")
      )`);
  }
}
