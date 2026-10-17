import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hackathons and competitions on any event: a rubric and deadline,
 * submissions from participants (one per team for team events), judges who
 * score through a private link, and achievements for the winners.
 */
export class Competitions1776500000022 implements MigrationInterface {
  name = 'Competitions1776500000022';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "competitions" (
        "event_id" uuid NOT NULL,
        "rubric" jsonb NOT NULL DEFAULT '[]',
        "submissions_close_at" TIMESTAMP,
        "results_published_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_competitions" PRIMARY KEY ("event_id"),
        CONSTRAINT "FK_competitions_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "submissions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "team_id" uuid,
        "submitted_by" uuid NOT NULL,
        "title" character varying(150) NOT NULL,
        "summary" text,
        "links" jsonb NOT NULL DEFAULT '[]',
        "file_url" character varying(500),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_submissions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_submissions_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_submissions_team" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_submissions_user" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    // One per team, or one per person when they enter alone.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_submissions_team" ON "submissions" ("event_id", "team_id") WHERE "team_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_submissions_solo" ON "submissions" ("event_id", "submitted_by") WHERE "team_id" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "judges" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "email" character varying(254) NOT NULL,
        "token_hash" character varying(64) NOT NULL,
        "invited_by" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_judges" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_judges_event_email" UNIQUE ("event_id", "email"),
        CONSTRAINT "UQ_judges_token" UNIQUE ("token_hash"),
        CONSTRAINT "FK_judges_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "scores" (
        "judge_id" uuid NOT NULL,
        "submission_id" uuid NOT NULL,
        "marks" jsonb NOT NULL DEFAULT '{}',
        "total" numeric(8,2) NOT NULL DEFAULT 0,
        "comment" text,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_scores" PRIMARY KEY ("judge_id", "submission_id"),
        CONSTRAINT "FK_scores_judge" FOREIGN KEY ("judge_id") REFERENCES "judges"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_scores_submission" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "achievements" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid,
        "club_id" uuid NOT NULL,
        "title" character varying(100) NOT NULL,
        "rank" integer,
        "submission_id" uuid,
        "team_id" uuid,
        "user_ids" uuid[] NOT NULL DEFAULT '{}',
        "awarded_on" date NOT NULL DEFAULT CURRENT_DATE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_achievements" PRIMARY KEY ("id"),
        CONSTRAINT "FK_achievements_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_achievements_club" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_achievements_submission" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_achievements_team" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_achievements_event" ON "achievements" ("event_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_achievements_users" ON "achievements" USING GIN ("user_ids")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "achievements"`);
    await queryRunner.query(`DROP TABLE "scores"`);
    await queryRunner.query(`DROP TABLE "judges"`);
    await queryRunner.query(`DROP TABLE "submissions"`);
    await queryRunner.query(`DROP TABLE "competitions"`);
  }
}
