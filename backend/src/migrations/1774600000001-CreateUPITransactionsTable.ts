import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

/**
 * Create UPI transactions table for manual-confirm payment flow.
 * Stores UPI payment attempts with status tracking and manual confirmation logic.
 */
export class CreateUPITransactionsTable1774600000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'upi_transactions',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          {
            name: 'user_id',
            type: 'uuid',
            isNullable: false,
          },
          {
            name: 'registration_id',
            type: 'uuid',
            isNullable: false,
          },
          {
            name: 'amount',
            type: 'numeric',
            precision: 10,
            scale: 2,
            isNullable: false,
          },
          {
            name: 'razorpay_order_id',
            type: 'varchar',
            length: '100',
            isNullable: true,
          },
          {
            name: 'razorpay_payment_id',
            type: 'varchar',
            length: '100',
            isNullable: true,
          },
          {
            name: 'upi_address',
            type: 'varchar',
            length: '500',
            isNullable: true,
          },
          {
            name: 'vpa',
            type: 'varchar',
            length: '500',
            isNullable: true,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['INITIATED', 'PENDING', 'CONFIRMED', 'FAILED', 'EXPIRED'],
            default: "'INITIATED'",
            isNullable: false,
          },
          {
            name: 'manual_confirmation_attempts',
            type: 'int',
            default: 0,
            isNullable: false,
          },
          {
            name: 'confirmed_at',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'expires_at',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'metadata',
            type: 'jsonb',
            isNullable: true,
          },
          {
            name: 'created_at',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
            isNullable: false,
          },
          {
            name: 'updated_at',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
            isNullable: false,
          },
        ],
        foreignKeys: [
          {
            columnNames: ['user_id'],
            referencedTableName: 'users',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          },
          {
            columnNames: ['registration_id'],
            referencedTableName: 'registrations',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          },
        ],
      }),
    );

    await queryRunner.createIndex(
      'upi_transactions',
      new TableIndex({
        columnNames: ['user_id'],
      }),
    );

    await queryRunner.createIndex(
      'upi_transactions',
      new TableIndex({
        columnNames: ['registration_id'],
      }),
    );

    await queryRunner.createIndex(
      'upi_transactions',
      new TableIndex({
        columnNames: ['razorpay_payment_id'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('upi_transactions');
  }
}
