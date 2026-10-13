import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGuestRegistrations1774100000001 implements MigrationInterface {
  name = 'CreateGuestRegistrations1774100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "guest_registration_status_enum"
        AS ENUM ('CONFIRMED', 'ATTENDED', 'CANCELLED')
    `);

    await queryRunner.query(`
      CREATE TABLE "guest_registrations" (
        "id"            UUID                               NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"      UUID                               NOT NULL,
        "name"          VARCHAR(255)                       NOT NULL,
        "email"         VARCHAR(255)                       NOT NULL,
        "institution"   VARCHAR(255)                       NOT NULL,
        "mobile"        VARCHAR(20)                        NOT NULL,
        "qr_code_hash"  VARCHAR(64)                        NOT NULL,
        "status"        "guest_registration_status_enum"   NOT NULL DEFAULT 'CONFIRMED',
        "checked_in_at" TIMESTAMP,
        "created_at"    TIMESTAMP                          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_guest_registrations"           PRIMARY KEY ("id"),
        CONSTRAINT "UQ_guest_registrations_qr_hash"   UNIQUE ("qr_code_hash"),
        CONSTRAINT "FK_guest_registrations_event_id"  FOREIGN KEY ("event_id")
          REFERENCES "events" ("id") ON DELETE CASCADE
      )
    `);

    // Hot path: QR scan lookup
    await queryRunner.query(`
      CREATE INDEX "IDX_guest_registrations_qr_code_hash"
        ON "guest_registrations" ("qr_code_hash")
    `);

    // Event guest list lookup
    await queryRunner.query(`
      CREATE INDEX "IDX_guest_registrations_event_id"
        ON "guest_registrations" ("event_id")
    `);

    // Feature flag column on events
    await queryRunner.query(`
      ALTER TABLE "events"
      ADD COLUMN "allow_guest_registration" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN "allow_guest_registration"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_guest_registrations_event_id"`);
    await queryRunner.query(
      `DROP INDEX "IDX_guest_registrations_qr_code_hash"`,
    );
    await queryRunner.query(`DROP TABLE "guest_registrations"`);
    await queryRunner.query(`DROP TYPE "guest_registration_status_enum"`);
  }
}
