import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIsActiveToPlan1773900000006 implements MigrationInterface {
  name = 'AddIsActiveToPlan1773900000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // SubscriptionPlan.isActive is referenced in BillingService.initiateUpgrade()
    // and declared in the entity, but was omitted from migration
    // 1773900000001-CreateSubscriptionPlans.
    //
    // All seeded plans are active; new plans created via admin tools will
    // default to true. Setting isActive=false on a plan prevents colleges
    // from being upgraded onto it (e.g. a plan being sunset).
    await queryRunner.query(`
      ALTER TABLE "subscription_plans"
        ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT TRUE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "subscription_plans"
        DROP COLUMN IF EXISTS "is_active"
    `);
  }
}
