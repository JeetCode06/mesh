import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixRegistrationsTeamIdToUuid1773900000010 implements MigrationInterface {
  name = 'FixRegistrationsTeamIdToUuid1773900000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // registrations.team_id is currently VARCHAR — a type mismatch with
    // teams.id which is a UUID primary key. This causes TypeORM to emit
    // implicit casts on every join, defeating index usage and causing
    // subtle bugs when UUIDs are compared as strings.
    //
    // Safe conversion strategy:
    //   Step 1 — NULL out any values that are not valid UUID format.
    //            These are data anomalies (e.g. placeholder strings from
    //            early dev). Using a regex rather than a CAST try/catch
    //            so the query is atomic and produces a clear pre-flight
    //            count before any destructive change.
    //   Step 2 — ALTER COLUMN TYPE using USING team_id::uuid. Postgres
    //            will reject any remaining non-NULL non-UUID values here,
    //            but Step 1 guarantees there are none.
    //   Step 3 — Add FK constraint to teams.id so future insertions are
    //            validated at the DB level.
    // ------------------------------------------------------------------ //

    // Step 1: NULL out malformed values
    const [result] = await queryRunner.query(`
      SELECT COUNT(*) as count
        FROM "registrations"
       WHERE "team_id" IS NOT NULL
         AND "team_id" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    `);

    const malformedCount = parseInt((result as { count: string }).count, 10);
    if (malformedCount > 0) {
      // Log how many rows were cleaned up so we have an audit trail
      console.log(
        `[Migration] Nulling ${malformedCount} malformed team_id value(s) in registrations.`,
      );
      await queryRunner.query(`
        UPDATE "registrations"
           SET "team_id" = NULL
         WHERE "team_id" IS NOT NULL
           AND "team_id" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      `);
    }

    // Step 2: Change column type VARCHAR → UUID
    await queryRunner.query(`
      ALTER TABLE "registrations"
        ALTER COLUMN "team_id" TYPE UUID
        USING "team_id"::uuid
    `);

    // Step 3: Add FK to teams.id — enforces referential integrity going forward.
    // ON DELETE SET NULL: if a team is deleted, registrations lose the reference
    // but are not deleted. This is the safest default for this relationship.
    await queryRunner.query(`
      ALTER TABLE "registrations"
        ADD CONSTRAINT "FK_registrations_team_id"
          FOREIGN KEY ("team_id")
          REFERENCES "teams" ("id")
          ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "registrations"
        DROP CONSTRAINT IF EXISTS "FK_registrations_team_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "registrations"
        ALTER COLUMN "team_id" TYPE VARCHAR
        USING "team_id"::text
    `);
  }
}
