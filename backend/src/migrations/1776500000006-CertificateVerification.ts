import { MigrationInterface, QueryRunner } from 'typeorm';

/** Certificates carry the code printed on them, so anyone can verify one. */
export class CertificateVerification1776500000006 implements MigrationInterface {
  name = 'CertificateVerification1776500000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "certificates"
        ADD COLUMN "verification_code" character varying(32),
        ADD COLUMN "revoked" boolean NOT NULL DEFAULT false`);
    // Certificates issued before codes were stored get a fresh one.
    await queryRunner.query(`
      UPDATE "certificates"
         SET "verification_code" = 'MESH-' || to_char("issued_at", 'YYYY') || '-' ||
             upper(substr(md5(random()::text || id::text), 1, 10))
       WHERE "verification_code" IS NULL`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_certificates_verification_code" ON "certificates" ("verification_code")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_certificates_verification_code"`);
    await queryRunner.query(`
      ALTER TABLE "certificates"
        DROP COLUMN "revoked",
        DROP COLUMN "verification_code"`);
  }
}
