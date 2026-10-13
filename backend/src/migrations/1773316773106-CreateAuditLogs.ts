import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLogs1773316773106 implements MigrationInterface {
  name = 'CreateAuditLogs1773316773106';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "actor_id" uuid, "actor_role" character varying, "action" character varying NOT NULL, "entity_type" character varying NOT NULL, "entity_id" uuid, "before_json" jsonb, "after_json" jsonb, "ip_address" character varying, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
  }
}
