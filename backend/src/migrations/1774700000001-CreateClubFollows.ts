import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateClubFollows1774700000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "club_follows" (
        "id"         uuid      NOT NULL DEFAULT uuid_generate_v4(),
        "club_id"    uuid      NOT NULL,
        "user_id"    uuid      NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_club_follows"          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_club_follows_club_user" UNIQUE ("club_id", "user_id"),
        CONSTRAINT "FK_club_follows_club"
          FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_club_follows_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_club_follows_user_id" ON "club_follows" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_club_follows_club_id" ON "club_follows" ("club_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_club_follows_club_id"`);
    await queryRunner.query(`DROP INDEX "IDX_club_follows_user_id"`);
    await queryRunner.query(`DROP TABLE "club_follows"`);
  }
}
