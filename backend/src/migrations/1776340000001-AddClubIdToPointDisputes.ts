import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClubIdToPointDisputes1776340000001
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes"
       ADD COLUMN IF NOT EXISTS "club_id" UUID REFERENCES "clubs"("id") ON DELETE SET NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP COLUMN IF EXISTS "club_id"`,
    );
  }
}
