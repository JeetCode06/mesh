import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRollNumberPatternToColleges1776330000001
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "colleges" ADD COLUMN IF NOT EXISTS "roll_number_pattern" TEXT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "colleges" DROP COLUMN IF EXISTS "roll_number_pattern"`,
    );
  }
}
