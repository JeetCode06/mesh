import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

/**
 * Create notification logs table for unified NotificationService.
 * Tracks all notifications sent across email, push, SMS, and webhooks.
 */
export class CreateNotificationLogsTable1774700000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'notification_logs',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          {
            name: 'notification_id',
            type: 'varchar',
            length: '50',
            isUnique: true,
            isNullable: false,
          },
          {
            name: 'user_id',
            type: 'uuid',
            isNullable: false,
          },
          {
            name: 'template',
            type: 'varchar',
            length: '50',
            isNullable: false,
          },
          {
            name: 'channels',
            type: 'text',
            isNullable: false,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['PENDING', 'SUCCESS', 'FAILED', 'ERROR'],
            default: "'PENDING'",
            isNullable: false,
          },
          {
            name: 'data',
            type: 'jsonb',
            isNullable: true,
          },
          {
            name: 'metadata',
            type: 'jsonb',
            isNullable: true,
          },
          {
            name: 'error_message',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'created_at',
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
        ],
      }),
    );

    await queryRunner.createIndex(
      'notification_logs',
      new TableIndex({
        columnNames: ['user_id'],
      }),
    );

    await queryRunner.createIndex(
      'notification_logs',
      new TableIndex({
        columnNames: ['notification_id'],
      }),
    );

    await queryRunner.createIndex(
      'notification_logs',
      new TableIndex({
        columnNames: ['template'],
      }),
    );

    await queryRunner.createIndex(
      'notification_logs',
      new TableIndex({
        columnNames: ['status'],
      }),
    );

    await queryRunner.createIndex(
      'notification_logs',
      new TableIndex({
        columnNames: ['created_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('notification_logs');
  }
}
