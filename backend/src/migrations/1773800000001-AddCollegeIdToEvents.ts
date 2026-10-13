import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCollegeIdToEvents1773800000001 implements MigrationInterface {
  name = 'AddCollegeIdToEvents1773800000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add nullable first so the backfill can run before we enforce NOT NULL
    await queryRunner.query(`
      ALTER TABLE "events"
      ADD COLUMN "college_id" uuid
    `);

    // Backfill from events → clubs → colleges
    await queryRunner.query(`
      UPDATE "events" e
      SET "college_id" = c."college_id"
      FROM "clubs" c
      WHERE c."id" = e."club_id"
    `);

    // Pre-flight: fail clearly if any rows weren't backfilled
    const nullCount = await queryRunner.query(`
      SELECT COUNT(*) AS cnt FROM "events" WHERE "college_id" IS NULL
    `);
    if (parseInt((nullCount[0] as { cnt: string }).cnt, 10) > 0) {
      throw new Error(
        'AddCollegeIdToEvents: some events have no club or the club has no college_id. ' +
          'Fix orphaned rows before re-running this migration.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE "events" ALTER COLUMN "college_id" SET NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_events_college_id" ON "events" ("college_id")
    `);

    await queryRunner.query(`
      ALTER TABLE "events"
      ADD CONSTRAINT "FK_events_college_id"
      FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "events" DROP CONSTRAINT "FK_events_college_id"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_events_college_id"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "college_id"`);
  }
}
