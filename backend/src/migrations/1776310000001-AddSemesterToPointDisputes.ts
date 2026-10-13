import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSemesterToPointDisputes1776310000001
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" ADD COLUMN IF NOT EXISTS "semester" VARCHAR(20)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP COLUMN IF EXISTS "semester"`,
    );
  }
}
