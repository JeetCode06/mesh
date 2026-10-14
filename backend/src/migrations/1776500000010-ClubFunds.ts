import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Club funds without a payment gateway: registrations paid by UPI and
 * confirmed by the club's treasurer, a ledger, event budgets and
 * reimbursements.
 */
export class ClubFunds1776500000010 implements MigrationInterface {
  name = 'ClubFunds1776500000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Who may confirm payments and keep the books (leads always can).
    await queryRunner.query(
      `ALTER TABLE "club_memberships" ADD "can_manage_funds" boolean NOT NULL DEFAULT false`,
    );

    // Paying a club directly over UPI.
    await queryRunner.query(`
      ALTER TABLE "registrations"
        ADD "payment_ref" character varying(16),
        ADD "payment_utr" character varying(40),
        ADD "utr_submitted_at" TIMESTAMP,
        ADD "payment_confirmed_at" TIMESTAMP,
        ADD "payment_confirmed_by" uuid,
        ADD "payment_note" text`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_registrations_payment_ref" ON "registrations" ("payment_ref") WHERE "payment_ref" IS NOT NULL`,
    );
    // One bank transaction can pay for one ticket.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_registrations_payment_utr" ON "registrations" ("payment_utr") WHERE "payment_utr" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "ledger_entries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "club_id" uuid NOT NULL,
        "event_id" uuid,
        "kind" character varying(10) NOT NULL,
        "category" character varying(60) NOT NULL,
        "amount_paise" bigint NOT NULL,
        "description" character varying(300) NOT NULL,
        "occurred_on" date NOT NULL,
        "receipt_url" text,
        "source" character varying(20) NOT NULL DEFAULT 'manual',
        "source_id" uuid,
        "created_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ledger_entries" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_ledger_kind" CHECK ("kind" IN ('income', 'expense')),
        CONSTRAINT "CHK_ledger_amount" CHECK ("amount_paise" > 0),
        CONSTRAINT "CHK_ledger_source" CHECK ("source" IN ('manual', 'registration', 'reimbursement')),
        CONSTRAINT "FK_ledger_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ledger_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_ledger_creator" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_ledger_club_date" ON "ledger_entries" ("club_id", "occurred_on")`,
    );
    // A payment or reimbursement is posted once.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_ledger_source" ON "ledger_entries" ("source", "source_id") WHERE "source_id" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "budget_lines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "kind" character varying(10) NOT NULL,
        "category" character varying(60) NOT NULL,
        "planned_paise" bigint NOT NULL,
        "note" character varying(300),
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_budget_lines" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_budget_kind" CHECK ("kind" IN ('income', 'expense')),
        CONSTRAINT "CHK_budget_amount" CHECK ("planned_paise" >= 0),
        CONSTRAINT "FK_budget_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_budget_event" ON "budget_lines" ("event_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "reimbursements" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "club_id" uuid NOT NULL,
        "event_id" uuid,
        "requester_id" uuid,
        "amount_paise" bigint NOT NULL,
        "category" character varying(60) NOT NULL,
        "description" character varying(300) NOT NULL,
        "receipt_url" text,
        "status" character varying(10) NOT NULL DEFAULT 'pending',
        "decided_by" uuid,
        "decided_at" TIMESTAMP,
        "decision_note" character varying(300),
        "paid_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reimbursements" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_reimbursement_amount" CHECK ("amount_paise" > 0),
        CONSTRAINT "CHK_reimbursement_status" CHECK ("status" IN ('pending', 'approved', 'rejected', 'paid')),
        CONSTRAINT "FK_reimbursement_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reimbursement_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_reimbursement_requester" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_reimbursements_club_status" ON "reimbursements" ("club_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "reimbursements"`);
    await queryRunner.query(`DROP TABLE "budget_lines"`);
    await queryRunner.query(`DROP TABLE "ledger_entries"`);
    await queryRunner.query(`DROP INDEX "UQ_registrations_payment_utr"`);
    await queryRunner.query(`DROP INDEX "UQ_registrations_payment_ref"`);
    await queryRunner.query(`
      ALTER TABLE "registrations"
        DROP COLUMN "payment_note",
        DROP COLUMN "payment_confirmed_by",
        DROP COLUMN "payment_confirmed_at",
        DROP COLUMN "utr_submitted_at",
        DROP COLUMN "payment_utr",
        DROP COLUMN "payment_ref"`);
    await queryRunner.query(
      `ALTER TABLE "club_memberships" DROP COLUMN "can_manage_funds"`,
    );
  }
}
