import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixTransactionRegistrationFkCascade1774600000001 implements MigrationInterface {
  name = 'FixTransactionRegistrationFkCascade1774600000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Drop the existing FK constraint (no cascade)
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "FK_5568af48b41803a8a9a3b7081d2"`,
    );

    // Re-add with ON DELETE CASCADE — when a registration is deleted,
    // its transactions are deleted automatically.
    await queryRunner.query(
      `ALTER TABLE "transactions"
       ADD CONSTRAINT "FK_5568af48b41803a8a9a3b7081d2"
       FOREIGN KEY ("registration_id")
       REFERENCES "registrations"("id")
       ON DELETE CASCADE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "FK_5568af48b41803a8a9a3b7081d2"`,
    );

    await queryRunner.query(
      `ALTER TABLE "transactions"
       ADD CONSTRAINT "FK_5568af48b41803a8a9a3b7081d2"
       FOREIGN KEY ("registration_id")
       REFERENCES "registrations"("id")`,
    );
  }
}
