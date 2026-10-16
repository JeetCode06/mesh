import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A student signing up with a password from a college Mesh doesn't know yet
 * describes it; the college is only created once their email is verified, so
 * nobody can claim a domain they don't have an address on.
 */
export class PendingCollege1776500000019 implements MigrationInterface {
  name = 'PendingCollege1776500000019';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "pending_college" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "pending_college"`,
    );
  }
}
