import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePollTables1774300000001 implements MigrationInterface {
  name = 'CreatePollTables1774300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "polls" (
        "id"          UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"    UUID          NOT NULL,
        "created_by"  UUID          NOT NULL,
        "question"    VARCHAR(500)  NOT NULL,
        "options"     JSONB         NOT NULL DEFAULT '[]',
        "is_active"   BOOLEAN       NOT NULL DEFAULT false,
        "created_at"  TIMESTAMP     NOT NULL DEFAULT now(),

        CONSTRAINT "PK_polls"           PRIMARY KEY ("id"),
        CONSTRAINT "FK_polls_event_id"  FOREIGN KEY ("event_id")
          REFERENCES "events" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_polls_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_polls_event_id" ON "polls" ("event_id")
    `);

    // Partial index — fast lookup for "is there an active poll for this event?"
    await queryRunner.query(`
      CREATE INDEX "IDX_polls_event_active"
        ON "polls" ("event_id")
        WHERE is_active = true
    `);

    await queryRunner.query(`
      CREATE TABLE "poll_votes" (
        "id"           UUID      NOT NULL DEFAULT uuid_generate_v4(),
        "poll_id"      UUID      NOT NULL,
        "user_id"      UUID      NOT NULL,
        "option_index" SMALLINT  NOT NULL,
        "voted_at"     TIMESTAMP NOT NULL DEFAULT now(),

        CONSTRAINT "PK_poll_votes"              PRIMARY KEY ("id"),
        CONSTRAINT "UQ_poll_votes_poll_user"    UNIQUE ("poll_id", "user_id"),
        CONSTRAINT "FK_poll_votes_poll_id"      FOREIGN KEY ("poll_id")
          REFERENCES "polls" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_poll_votes_user_id"      FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_poll_votes_poll_id" ON "poll_votes" ("poll_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_poll_votes_poll_id"`);
    await queryRunner.query(`DROP TABLE "poll_votes"`);
    await queryRunner.query(`DROP INDEX "IDX_polls_event_active"`);
    await queryRunner.query(`DROP INDEX "IDX_polls_event_id"`);
    await queryRunner.query(`DROP TABLE "polls"`);
  }
}
