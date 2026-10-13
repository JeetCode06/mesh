import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * People connect with each other. A connection reveals email, and phone if
 * the person allows it.
 */
export class CreateConnections1776500000004 implements MigrationInterface {
  name = 'CreateConnections1776500000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "phone" character varying(20)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "show_phone" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."connections_status_enum" AS ENUM('pending', 'accepted')`,
    );
    await queryRunner.query(`
      CREATE TABLE "connections" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "requester_id" uuid NOT NULL,
        "addressee_id" uuid NOT NULL,
        "status" "public"."connections_status_enum" NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "responded_at" TIMESTAMP,
        CONSTRAINT "PK_connections" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_connections_not_self" CHECK ("requester_id" <> "addressee_id"),
        CONSTRAINT "FK_connections_requester" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_connections_addressee" FOREIGN KEY ("addressee_id") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    // One row per pair of people, whichever of them asked first.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_connections_pair" ON "connections" (LEAST("requester_id", "addressee_id"), GREATEST("requester_id", "addressee_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_connections_addressee" ON "connections" ("addressee_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "connections"`);
    await queryRunner.query(`DROP TYPE "public"."connections_status_enum"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "show_phone"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "phone"`);
  }
}
