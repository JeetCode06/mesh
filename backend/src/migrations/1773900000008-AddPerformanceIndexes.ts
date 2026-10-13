import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPerformanceIndexes1773900000008 implements MigrationInterface {
  name = 'AddPerformanceIndexes1773900000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // All 7 indexes identified in Section 3.3 as missing.
    //
    // Using IF NOT EXISTS on every index so this migration is idempotent
    // in case any were added manually during development.
    // ------------------------------------------------------------------ //

    // registrations(user_id) — GET /registrations/my-registrations,
    // waitlist lookups, certificate eligibility checks all filter by user.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_registrations_user_id"
        ON "registrations" ("user_id")
    `);

    // registrations(event_id) — GET /events/:id/registrations, capacity
    // checks, QR scan lookups, certificate generation all filter by event.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_registrations_event_id"
        ON "registrations" ("event_id")
    `);

    // registrations(status) — frequently filtered alongside event_id/user_id.
    // Composite on (event_id, status) covers the most common pattern, but a
    // standalone index on status is useful for admin reports.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_registrations_status"
        ON "registrations" ("status")
    `);

    // registrations(qr_code_hash) WHERE NOT NULL — QR scan path is latency-
    // critical (live event door). Partial index excludes the large set of
    // pending/waitlisted registrations that have no QR code yet.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_registrations_qr_code_hash"
        ON "registrations" ("qr_code_hash")
        WHERE "qr_code_hash" IS NOT NULL
    `);

    // club_memberships(user_id) — "my clubs" queries, role checks on every
    // event creation / QR scan call. Currently requires a full table scan.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_club_memberships_user_id"
        ON "club_memberships" ("user_id")
    `);

    // point_disputes(user_id, status) — Faculty Advisor dispute review list
    // and student "my disputes" endpoint both filter by user + status.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_point_disputes_user_id_status"
        ON "point_disputes" ("user_id", "status")
    `);

    // transactions(registration_id) — refund lookup, receipt generation,
    // and audit log queries all join transactions → registrations.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_transactions_registration_id"
        ON "transactions" ("registration_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_transactions_registration_id"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_point_disputes_user_id_status"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_club_memberships_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_registrations_qr_code_hash"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_registrations_status"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_registrations_event_id"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_registrations_user_id"`);
  }
}
