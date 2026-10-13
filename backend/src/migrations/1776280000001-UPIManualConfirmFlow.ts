import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Block 3: UPI Manual-Confirm Payment Flow
 *
 * Patched: registration_status is a varchar column, not an enum, so we don't
 * extend any enum type; the new status values are just string literals that
 * the application checks. Partial indexes reference the strings directly.
 */
export class UPIManualConfirmFlow1776280000001 implements MigrationInterface {
  name = 'UPIManualConfirmFlow1776280000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── Registrations: payment + UPI columns ─────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE registrations
      ADD COLUMN payment_method varchar(20) NOT NULL DEFAULT 'FREE'
    `);

    await queryRunner.query(`
      ALTER TABLE registrations
      ADD COLUMN price_at_registration numeric(10, 2),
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

    // ── Layer 2: at most one pending UPI verification per user ───────────────
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_user_one_pending_upi
      ON registrations(user_id)
      WHERE status = 'PENDING_VERIFICATION'
    `);

    // ── Layer 3: at most one pending UPI payment per user ────────────────────
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_user_one_pending_payment
      ON registrations(user_id)
      WHERE status = 'PENDING_PAYMENT'
    `);

    // ── Layer 7: txn IDs are globally unique ─────────────────────────────────
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_reg_upi_txn_global
      ON registrations(upi_txn_id)
      WHERE upi_txn_id IS NOT NULL
    `);

    // ── Replace the InitialSchema (user_id, event_id) unique with a partial ─
    // one that allows re-registration after CANCELLED/NO_SHOW.
    await queryRunner.query(`
      ALTER TABLE registrations
      DROP CONSTRAINT IF EXISTS "UQ_4a9503004f3598e35e0e5c46368"
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_user_one_reg_per_event
      ON registrations(user_id, event_id)
      WHERE status NOT IN ('CANCELLED', 'NO_SHOW')
    `);

    // ── Events: UPI receiving details ────────────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE events
      ADD COLUMN upi_id varchar(100),
      ADD COLUMN upi_payee_name varchar(200)
    `);

    // ── Users: strike tracking (Layer 4) ─────────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN upi_strike_count integer NOT NULL DEFAULT 0,
      ADD COLUMN upi_blocked_until timestamp NULL
    `);

    // ── Users: roll_number uniqueness within a college (Layer 8, anti-sock) ─
    // Partial unique INDEX, not a constraint — Postgres doesn't allow WHERE on
    // a constraint. An earlier migration already added a global partial unique
    // on roll_number alone (IDX_users_roll_number_unique); we keep that and
    // additionally enforce the (college_id, roll_number) pair.
    await queryRunner.query(`
      CREATE UNIQUE INDEX idx_users_college_roll_number
      ON users(college_id, roll_number)
      WHERE roll_number IS NOT NULL
    `);

    // ── upi_payment_attempts: audit trail ────────────────────────────────────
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

    // ── lead_verification_stats: anti-collusion metrics ──────────────────────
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

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_verification_stats_outliers`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS lead_verification_stats`);

    await queryRunner.query(`DROP INDEX IF EXISTS idx_upi_attempts_verifier`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_upi_attempts_user_recent`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS upi_payment_attempts`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_users_college_roll_number`,
    );

    await queryRunner.query(`
      ALTER TABLE users
      DROP COLUMN IF EXISTS upi_blocked_until,
      DROP COLUMN IF EXISTS upi_strike_count
    `);

    await queryRunner.query(`
      ALTER TABLE events
      DROP COLUMN IF EXISTS upi_payee_name,
      DROP COLUMN IF EXISTS upi_id
    `);

    await queryRunner.query(`DROP INDEX IF EXISTS idx_user_one_reg_per_event`);
    // Restore the original constraint
    await queryRunner.query(`
      ALTER TABLE registrations
      ADD CONSTRAINT "UQ_4a9503004f3598e35e0e5c46368" UNIQUE ("user_id", "event_id")
    `);

    await queryRunner.query(`DROP INDEX IF EXISTS idx_reg_upi_txn_global`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_user_one_pending_payment`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS idx_user_one_pending_upi`);

    await queryRunner.query(`
      ALTER TABLE registrations
      DROP COLUMN IF EXISTS refund_completed_by,
      DROP COLUMN IF EXISTS refund_completed_at,
      DROP COLUMN IF EXISTS refund_txn_id,
      DROP COLUMN IF EXISTS refund_required,
      DROP COLUMN IF EXISTS upi_verified_amount,
      DROP COLUMN IF EXISTS upi_verified_at,
      DROP COLUMN IF EXISTS upi_verified_by,
      DROP COLUMN IF EXISTS upi_submitted_at,
      DROP COLUMN IF EXISTS upi_txn_id,
      DROP COLUMN IF EXISTS price_at_registration,
      DROP COLUMN IF EXISTS payment_method
    `);
  }
}
