import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVolunteerTables1774200000001 implements MigrationInterface {
  name = 'CreateVolunteerTables1774200000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "volunteer_stations" (
        "id"         UUID        NOT NULL DEFAULT uuid_generate_v4(),
        "event_id"   UUID        NOT NULL,
        "name"       VARCHAR(255) NOT NULL,
        "capacity"   INTEGER     NOT NULL DEFAULT 1,
        "start_time" TIMESTAMP   NOT NULL,
        "end_time"   TIMESTAMP   NOT NULL,
        "created_at" TIMESTAMP   NOT NULL DEFAULT now(),

        CONSTRAINT "PK_volunteer_stations"          PRIMARY KEY ("id"),
        CONSTRAINT "FK_volunteer_stations_event_id" FOREIGN KEY ("event_id")
          REFERENCES "events" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_volunteer_stations_event_id"
        ON "volunteer_stations" ("event_id")
    `);

    await queryRunner.query(`
      CREATE TABLE "volunteer_assignments" (
        "id"          UUID         NOT NULL DEFAULT uuid_generate_v4(),
        "station_id"  UUID         NOT NULL,
        "user_id"     UUID         NOT NULL,
        "assigned_by" UUID         NOT NULL,
        "notes"       VARCHAR(500),
        "confirmed"   BOOLEAN      NOT NULL DEFAULT false,
        "created_at"  TIMESTAMP    NOT NULL DEFAULT now(),

        CONSTRAINT "PK_volunteer_assignments"             PRIMARY KEY ("id"),
        CONSTRAINT "UQ_volunteer_assignments_station_user" UNIQUE ("station_id", "user_id"),
        CONSTRAINT "FK_volunteer_assignments_station_id"  FOREIGN KEY ("station_id")
          REFERENCES "volunteer_stations" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_volunteer_assignments_user_id"     FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_volunteer_assignments_assigned_by" FOREIGN KEY ("assigned_by")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_volunteer_assignments_station_id"
        ON "volunteer_assignments" ("station_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_volunteer_assignments_user_id"
        ON "volunteer_assignments" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_volunteer_assignments_user_id"`);
    await queryRunner.query(
      `DROP INDEX "IDX_volunteer_assignments_station_id"`,
    );
    await queryRunner.query(`DROP TABLE "volunteer_assignments"`);
    await queryRunner.query(`DROP INDEX "IDX_volunteer_stations_event_id"`);
    await queryRunner.query(`DROP TABLE "volunteer_stations"`);
  }
}
