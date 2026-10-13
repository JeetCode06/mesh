import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRazorpayPlanIdToSubscriptionPlans1773900000007 implements MigrationInterface {
  name = 'AddRazorpayPlanIdToSubscriptionPlans1773900000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ------------------------------------------------------------------ //
    // razorpay_plan_id — stores the Razorpay Plan object ID for each
    // subscription tier (e.g. "plan_ABC123XYZ").
    //
    // Created lazily on the first college upgrade attempt via
    // BillingService.initiateUpgrade(), then cached here permanently.
    // TRIAL plan always remains NULL (not a paid plan, no Razorpay Plan).
    //
    // Nullable: existing rows (TRIAL, STARTER, GROWTH, ENTERPRISE) start
    // with NULL until the first upgrade to that plan is initiated.
    // ------------------------------------------------------------------ //
    await queryRunner.query(`
      ALTER TABLE "subscription_plans"
        ADD COLUMN "razorpay_plan_id" VARCHAR(100)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "subscription_plans"
        DROP COLUMN IF EXISTS "razorpay_plan_id"
    `);
  }
}
