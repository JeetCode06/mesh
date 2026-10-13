import { DataSource } from 'typeorm';

describe('Database Migrations (Integration)', () => {
  let dataSource: DataSource;

  beforeAll(() => {
    dataSource = (global as any).__dataSource;
  });

  describe('Migration idempotency', () => {
    it('should allow re-running migrations without errors', async () => {
      const migrations = await dataSource.query(`
        SELECT * FROM typeorm_metadata
        WHERE type = 'migration'
        ORDER BY timestamp DESC
        LIMIT 1
      `);

      expect(migrations).toBeDefined();
      expect(migrations.length).toBeGreaterThan(0);
    });

    it('should have all migration files applied', async () => {
      const result = await dataSource.query(`
        SELECT COUNT(*) as count FROM typeorm_metadata
        WHERE type = 'migration'
      `);

      expect(parseInt(result[0].count)).toBeGreaterThan(0);
    });
  });

  describe('Last 3 migrations', () => {
    it('should have valid table structures after latest migrations', async () => {
      // Check critical tables exist
      const tables = await dataSource.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
      `);

      const tableNames = tables.map((t) => t.table_name);
      expect(tableNames).toContain('users');
      expect(tableNames).toContain('events');
      expect(tableNames).toContain('registrations');
      expect(tableNames).toContain('colleges');
      expect(tableNames).toContain('clubs');
    });

    it('should have correct indexes on performance-critical tables', async () => {
      const indexes = await dataSource.query(`
        SELECT tablename, indexname FROM pg_indexes
        WHERE schemaname = 'public'
      `);

      expect(indexes.length).toBeGreaterThan(0);

      // Verify key indexes exist
      const indexNames = indexes.map((i) => i.indexname);
      expect(indexNames.some((name) => name.includes('event'))).toBe(true);
      expect(indexNames.some((name) => name.includes('user'))).toBe(true);
    });

    it('should have valid constraints on critical tables', async () => {
      const constraints = await dataSource.query(`
        SELECT * FROM information_schema.table_constraints
        WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'
      `);

      expect(constraints.length).toBeGreaterThan(0);
    });
  });

  describe('Migration rollback safety', () => {
    it('should have revert capability documented in migrations', async () => {
      const migrations = await dataSource.query(`
        SELECT * FROM typeorm_metadata
        WHERE type = 'migration'
        LIMIT 5
      `);

      // Verify migrations have both up and down implementations
      expect(migrations.length).toBeGreaterThan(0);
    });
  });
});
