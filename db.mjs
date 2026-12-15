import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import { migrate } from './db/migrate.mjs';

export { DB_SCHEMA_VERSION } from './db/migrate.mjs';

export function openDb(path = process.env.DB_PATH || './data/teamtime.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;');
    migrate(db);
    db.exec('PRAGMA journal_mode=WAL;');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
