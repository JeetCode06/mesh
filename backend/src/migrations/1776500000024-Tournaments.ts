import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sports tournaments on any event: a knockout bracket or a league, drawn
 * from the event's registered teams (or people), scored live, with the
 * winners recorded as achievements.
 */
export class Tournaments1776500000024 implements MigrationInterface {
  name = 'Tournaments1776500000024';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "tournaments" (
        "event_id" uuid NOT NULL,
        "format" character varying(10) NOT NULL,
        "sport" character varying(40),
        "points_win" integer NOT NULL DEFAULT 3,
        "points_draw" integer NOT NULL DEFAULT 1,
        "points_loss" integer NOT NULL DEFAULT 0,
        "drawn_at" TIMESTAMP,
        "finished_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tournaments" PRIMARY KEY ("event_id"),
        CONSTRAINT "CHK_tournaments_format" CHECK ("format" IN ('knockout', 'league')),
        CONSTRAINT "FK_tournaments_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "tournament_entrants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "team_id" uuid,
        "user_id" uuid,
        "name" character varying(100) NOT NULL,
        "seed" integer NOT NULL,
        CONSTRAINT "PK_tournament_entrants" PRIMARY KEY ("id"),
        CONSTRAINT "FK_tournament_entrants_event" FOREIGN KEY ("event_id") REFERENCES "tournaments"("event_id") ON DELETE CASCADE,
        CONSTRAINT "FK_tournament_entrants_team" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_tournament_entrants_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_tournament_entrants_event" ON "tournament_entrants" ("event_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "matches" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "round" integer NOT NULL,
        "position" integer NOT NULL,
        "home_id" uuid,
        "away_id" uuid,
        "home_score" integer,
        "away_score" integer,
        "status" character varying(10) NOT NULL DEFAULT 'scheduled',
        "winner_id" uuid,
        "starts_at" TIMESTAMP,
        "venue" character varying(100),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_matches" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_matches_slot" UNIQUE ("event_id", "round", "position"),
        CONSTRAINT "CHK_matches_status" CHECK ("status" IN ('scheduled', 'live', 'finished')),
        CONSTRAINT "FK_matches_event" FOREIGN KEY ("event_id") REFERENCES "tournaments"("event_id") ON DELETE CASCADE,
        CONSTRAINT "FK_matches_home" FOREIGN KEY ("home_id") REFERENCES "tournament_entrants"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_matches_away" FOREIGN KEY ("away_id") REFERENCES "tournament_entrants"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_matches_winner" FOREIGN KEY ("winner_id") REFERENCES "tournament_entrants"("id") ON DELETE SET NULL
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "matches"`);
    await queryRunner.query(`DROP TABLE "tournament_entrants"`);
    await queryRunner.query(`DROP TABLE "tournaments"`);
  }
}
