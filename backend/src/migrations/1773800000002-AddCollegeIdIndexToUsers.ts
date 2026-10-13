import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCollegeIdIndexToUsers1773800000002 implements MigrationInterface {
  name = 'AddCollegeIdIndexToUsers1773800000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // college_id is already a column on users — just add the index.
    // Required for FCM broadcast performance: findTokensByCollegeId() does a
    // full table scan without this when broadcasting to 1000+ users.
    await queryRunner.query(`
      CREATE INDEX "IDX_users_college_id" ON "users" ("college_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_users_college_id"`);
  }
}
