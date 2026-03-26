import fs from 'fs';
import path from 'path';

import { pool } from './pool';

export async function applyMigrations(): Promise<void> {
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  try {
    for (const fileName of files) {
      const already = await client.query(
        'SELECT 1 FROM schema_migrations WHERE file_name = $1',
        [fileName]
      );
      if (already.rows.length > 0) continue;

      const sqlPath = path.join(migrationsDir, fileName);
      const sql = fs.readFileSync(sqlPath, 'utf8');

      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(file_name) VALUES ($1)', [fileName]);
      await client.query('COMMIT');
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

