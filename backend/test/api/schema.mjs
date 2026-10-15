// Every column the entities use must exist in a freshly migrated database.
// Catches an entity changed without a migration, which otherwise only shows
// up as a 500 on the first request that touches it.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { check } from './lib.mjs';

export async function checkSchema(backend, database) {
  const require = createRequire(join(backend, 'package.json'));
  const { DataSource } = require('typeorm');
  const base = require(join(backend, 'dist', 'data-source.js')).default;
  const source = new DataSource({ ...base.options, database, logging: false, migrations: [] });
  await source.initialize();
  try {
    const rows = await source.query(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const actual = new Map(rows.map((r) => [`${r.table_name}.${r.column_name}`, r.is_nullable === 'YES']));
    const problems = [];
    for (const entity of source.entityMetadatas) {
      if (entity.tableType === 'view') continue;
      for (const column of entity.columns) {
        const key = `${entity.tableName}.${column.databaseName}`;
        if (!actual.has(key)) problems.push(`${key} is missing`);
        else if (!column.isNullable && actual.get(key) && !column.isPrimary) problems.push(`${key} allows NULL but the entity says it can't be`);
      }
    }
    check('entities match the migrated schema', problems.length === 0, problems.join('; '));
  } finally {
    await source.destroy();
  }
}
