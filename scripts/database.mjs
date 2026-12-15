import { DatabaseSync, backup } from 'node:sqlite';
import { chmod, link, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { openDb, DB_SCHEMA_VERSION } from '../db.mjs';

function checkDatabase(db) {
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') {
    throw new Error('SQLite integrity check failed');
  }
  if (db.prepare('PRAGMA foreign_key_check').get()) {
    throw new Error('SQLite foreign key check failed');
  }
  for (const table of ['projects', 'members', 'schedules', 'tasks', 'meetings']) {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) {
      throw new Error(`Missing Teamtime table: ${table}`);
    }
  }
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > DB_SCHEMA_VERSION) {
    throw new Error(`Unsupported Teamtime database version ${version}`);
  }
}

async function copyDatabase(command, source, target) {
  const staging = await mkdtemp(join(dirname(target), '.teamtime-db-'));
  const snapshot = join(staging, 'snapshot.sqlite');
  try {
    const original = new DatabaseSync(source, { readOnly: true });
    try {
      // The online backup API includes committed data still present in the WAL.
      await backup(original, snapshot);
    } finally {
      original.close();
    }
    const readonly = new DatabaseSync(snapshot, { readOnly: true });
    try {
      checkDatabase(readonly);
    } finally {
      readonly.close();
    }
    if (command === 'restore') {
      const restored = openDb(snapshot);
      try {
        checkDatabase(restored);
        restored.exec('PRAGMA journal_mode=DELETE;');
      } finally {
        restored.close();
      }
    }
    await chmod(snapshot, 0o600);
    // Publish the checked snapshot atomically without replacing any existing file.
    await link(snapshot, target);
    console.log(`${command}: ${target}`);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

const [command, input, output, ...extra] = process.argv.slice(2);
try {
  if (!['backup', 'restore'].includes(command) || !input || !output || extra.length) {
    throw new Error('Usage: node scripts/database.mjs <backup|restore> <source.sqlite> <new-target.sqlite>');
  }
  await copyDatabase(command, resolve(input), resolve(output));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Target already exists. Choose a new file.' : error.message);
  process.exitCode = 1;
}
