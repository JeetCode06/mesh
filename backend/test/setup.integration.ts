import { DataSource } from 'typeorm';
import { createDataSource } from '../src/data-source';

let dataSource: DataSource;

// Setup: Create database connection and run migrations
beforeAll(async () => {
  dataSource = await createDataSource();

  // Ensure database exists
  if (!dataSource.isInitialized) {
    await dataSource.initialize();
  }

  // Run migrations
  await dataSource.runMigrations();

  // Store in global for access in tests
  (global as any).__dataSource = dataSource;
});

// Teardown: Close database connection
afterAll(async () => {
  if (dataSource && dataSource.isInitialized) {
    await dataSource.destroy();
  }
});

// After each test, optionally seed fresh data or clear specific tables
afterEach(async () => {
  if (!dataSource) return;

  // Clear only non-system tables to keep tests isolated
  const entities = dataSource.entityMetadatas;
  for (const entity of entities) {
    if (!entity.tableName.startsWith('pg_')) {
      await dataSource.query(`TRUNCATE TABLE "${entity.tableName}" CASCADE`);
    }
  }
});
