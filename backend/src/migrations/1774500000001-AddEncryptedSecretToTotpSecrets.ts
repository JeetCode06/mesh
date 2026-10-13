import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * Add secret_encrypted column for AES-256-GCM encrypted TOTP secrets
 * Existing plaintext secrets remain in 'secret' column for backward compatibility during transition.
 * Future: set secret to NULL once all secrets are encrypted (via separate job).
 */
export class AddEncryptedSecretToTotpSecrets1774500000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'totp_secrets',
      new TableColumn({
        name: 'secret_encrypted',
        type: 'varchar',
        length: '256',
        isNullable: true,
        comment: 'AES-256-GCM encrypted TOTP secret (base64 encoded)',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('totp_secrets', 'secret_encrypted');
  }
}
