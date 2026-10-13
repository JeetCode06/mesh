import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

// Add email verification support for guest registrations
// Guests must verify email ownership before receiving QR ticket
export class AddGuestVerificationFields1776291000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'guest_registrations',
      new TableColumn({
        name: 'verification_token',
        type: 'varchar',
        length: '255',
        isNullable: true,
        comment: 'Token sent via email for ownership verification',
      }),
    );

    await queryRunner.addColumn(
      'guest_registrations',
      new TableColumn({
        name: 'email_verified_at',
        type: 'timestamp',
        isNullable: true,
        comment: 'Timestamp when email ownership was verified',
      }),
    );

    // Create index on verification_token for quick lookup during verification flow
    await queryRunner.query(`
      CREATE INDEX idx_guest_registrations_verification_token
        ON guest_registrations (verification_token)
        WHERE verification_token IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_guest_registrations_verification_token`,
    );
    await queryRunner.dropColumn('guest_registrations', 'email_verified_at');
    await queryRunner.dropColumn('guest_registrations', 'verification_token');
  }
}
