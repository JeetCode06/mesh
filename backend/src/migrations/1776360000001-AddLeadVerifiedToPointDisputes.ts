import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeadVerifiedToPointDisputes1776360000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" ADD COLUMN "lead_verified" boolean NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP COLUMN "lead_verified"`,
    );
  }
}
