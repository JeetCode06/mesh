import { MigrationInterface, QueryRunner } from 'typeorm';

/** In-app notifications: what each person sees under the bell. */
export class CreateInbox1776500000007 implements MigrationInterface {
  name = 'CreateInbox1776500000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "inbox_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "kind" character varying(40) NOT NULL,
        "title" character varying(200) NOT NULL,
        "body" text,
        "link" character varying(500),
        "read_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_inbox_items" PRIMARY KEY ("id"),
        CONSTRAINT "FK_inbox_items_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_inbox_items_user_created" ON "inbox_items" ("user_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_inbox_items_unread" ON "inbox_items" ("user_id") WHERE "read_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "inbox_items"`);
  }
}
