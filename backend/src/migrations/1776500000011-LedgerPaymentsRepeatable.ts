import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Someone can cancel a paid ticket and register again on the same row, so a
 * registration may be paid for more than once. Payments are kept from
 * double-posting by confirming only from "waiting for payment" under a row
 * lock; the one-entry-per-source rule now covers reimbursements only.
 */
export class LedgerPaymentsRepeatable1776500000011 implements MigrationInterface {
  name = 'LedgerPaymentsRepeatable1776500000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_ledger_source"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_ledger_reimbursement" ON "ledger_entries" ("source_id") WHERE "source" = 'reimbursement'`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ledger_source" ON "ledger_entries" ("source", "source_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_ledger_source"`);
    await queryRunner.query(`DROP INDEX "UQ_ledger_reimbursement"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_ledger_source" ON "ledger_entries" ("source", "source_id") WHERE "source_id" IS NOT NULL`,
    );
  }
}
