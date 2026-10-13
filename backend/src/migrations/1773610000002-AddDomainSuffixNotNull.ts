import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * this file was completely empty — the NOT NULL constraint on
 * colleges.domain_suffix was never applied to the DB.
 *
 * Runs a pre-flight check: if any colleges have a NULL domain_suffix we
 * refuse the migration with a clear error rather than silently failing or
 * corrupting data. Clean up NULL rows manually before running this migration.
 */
export class AddDomainSuffixNotNull1773610000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Pre-flight: ensure no existing rows would violate the NOT NULL constraint.
    const nullRows = await queryRunner.query(
      `SELECT COUNT(*) AS cnt FROM "colleges" WHERE "domain_suffix" IS NULL`,
    );
    const count = parseInt((nullRows as { cnt: string }[])[0]?.cnt ?? '0', 10);
    if (count > 0) {
      throw new Error(
        `AddDomainSuffixNotNull migration aborted: ${count} colleges have NULL domain_suffix. ` +
          `Set a domain_suffix on every college row before running this migration.`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE "colleges"
        ALTER COLUMN "domain_suffix" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "colleges"
        ALTER COLUMN "domain_suffix" DROP NOT NULL
    `);
  }
}
