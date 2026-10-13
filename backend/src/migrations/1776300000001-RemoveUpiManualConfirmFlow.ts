import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes the UPI manual-confirm payment flow (Block 3), now that
 * Razorpay-UPI (payments/upi.service.ts, upi_transactions table) is the
 * canonical paid-registration path. Drops the two tables, columns, and
 * indexes that only existed to support manual verification — everything
 * still used by the Razorpay flow (payment_method, price_at_registration,
 * idx_user_one_pending_payment, idx_user_one_reg_per_event,
 * idx_users_college_roll_number) is left untouched.
 */
export class RemoveUpiManualConfirmFlow1776300000001 implements MigrationInterface {
  name = 'RemoveUpiManualConfirmFlow1776300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── Anti-collusion / audit-trail tables (manual-confirm only) ───────────
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_verification_stats_outliers`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS lead_verification_stats`);

    await queryRunner.query(`DROP INDEX IF EXISTS idx_upi_attempts_verifier`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_upi_attempts_user_recent`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS upi_payment_attempts`);

    // ── Indexes that referenced the now-removed PENDING_VERIFICATION status
    //    or upi_txn_id column ─────────────────────────────────────────────
    await queryRunner.query(`DROP INDEX IF EXISTS idx_user_one_pending_upi`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_reg_upi_txn_global`);

    // ── Registrations: drop manual-confirm-only columns ──────────────────
    // payment_method and price_at_registration stay (used by the Razorpay
    // flow); the UPI-verification and manual-refund columns go.
    await queryRunner.query(`
      ALTER TABLE registrations
      DROP COLUMN IF EXISTS upi_txn_id,
      DROP COLUMN IF EXISTS upi_submitted_at,
      DROP COLUMN IF EXISTS upi_verified_by,
      DROP COLUMN IF EXISTS upi_verified_at,
      DROP COLUMN IF EXISTS upi_verified_amount,
      DROP COLUMN IF EXISTS refund_required,
      DROP COLUMN IF EXISTS refund_txn_id,
      DROP COLUMN IF EXISTS refund_completed_at,
      DROP COLUMN IF EXISTS refund_completed_by
    `);

    // ── Events: drop UPI-receiving details (only used to branch into the
    //    manual-confirm path in RegistrationsService.create()) ────────────
    await queryRunner.query(`
      ALTER TABLE events
      DROP COLUMN IF EXISTS upi_payee_name,
      DROP COLUMN IF EXISTS upi_id
    `);

    // ── Users: drop strike tracking (only ever written by the removed
    //    UPIService.applyStrike()) ──────────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE users
      DROP COLUMN IF EXISTS upi_blocked_until,
      DROP COLUMN IF EXISTS upi_strike_count
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN upi_strike_count integer NOT NULL DEFAULT 0,
      ADD COLUMN upi_blocked_until timestamp NULL
    `);

    await queryRunner.query(`
      ALTER TABLE events
      ADD COLUMN upi_id varchar(100),
      ADD COLUMN upi_payee_name varchar(200)
    `);

    await queryRunner.query(`
      ALTER TABLE registrations
      ADD COLUMN upi_txn_id varchar(50),
      ADD COLUMN upi_submitted_at timestamp,
      ADD COLUMN upi_verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN upi_verified_at timestamp,
      ADD COLUMN upi_verified_amount numeric(10, 2),
      ADD COLUMN refund_required boolean NOT NULL DEFAULT false,
      ADD COLUMN refund_txn_id varchar(50),
      ADD COLUMN refund_completed_at timestamp,
      ADD COLUMN refund_completed_by uuid REFERENCES users(id) ON DELETE SET NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_reg_upi_txn_global
      ON registrations(upi_txn_id)
      WHERE upi_txn_id IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_user_one_pending_upi
      ON registrations(user_id)
      WHERE status = 'PENDING_VERIFICATION'
    `);

    await queryRunner.query(`
      CREATE TABLE upi_payment_attempts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        registration_id uuid NULL REFERENCES registrations(id) ON DELETE SET NULL,
        upi_txn_id varchar(50),
        expected_amount numeric(10, 2) NOT NULL,
        verified_amount numeric(10, 2),
        result varchar(20) NOT NULL,
        reason varchar(50),
        reason_note text,
        submitted_at timestamp NOT NULL DEFAULT NOW(),
        verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
        verified_at timestamp
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_upi_attempts_user_recent
      ON upi_payment_attempts(user_id, submitted_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_upi_attempts_verifier
      ON upi_payment_attempts(verified_by, verified_at DESC)
      WHERE verified_by IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE lead_verification_stats (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        verifier_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        total_verifications integer NOT NULL DEFAULT 0,
        verified_count integer NOT NULL DEFAULT 0,
        reject_count integer NOT NULL DEFAULT 0,
        calculated_at timestamp NOT NULL DEFAULT NOW(),
        UNIQUE(verifier_id, event_id)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_verification_stats_outliers
      ON lead_verification_stats(verifier_id, calculated_at DESC)
    `);
  }
}
