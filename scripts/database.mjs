import { DatabaseSync, backup } from 'node:sqlite';
import { chmod, link, mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { openDb, DB_SCHEMA_VERSION } from '../db.mjs';
import { eraseMembers } from '../server/member-cleanup.mjs';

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

function reapplyErasures(db, entries) {
  if(!Array.isArray(entries))throw new Error('Erasure file must contain a JSON array.');
  for(const entry of entries){
    if(typeof entry?.project_id!=='string'||!Array.isArray(entry.member_ids)||
       !entry.member_ids.every(id=>typeof id==='string'&&id)){
      throw new Error('Erasure entries must contain project_id and member_ids.');
    }
    const lookup=db.prepare('SELECT project_id,role FROM members WHERE id=?');
    const memberIds=[];
    for(const id of entry.member_ids){
      const member=lookup.get(id);
      if(!member)continue;
      if(member.project_id!==entry.project_id||member.role==='owner'){
        throw new Error('Erasure conflicts with the restored project or its owner. Review the isolated copy.');
      }
      memberIds.push(id);
    }
    eraseMembers(db,entry.project_id,memberIds);
  }
}

async function copyDatabase(command, source, target, {erasureFile,revokeSessions}) {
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
        if(erasureFile)reapplyErasures(restored,JSON.parse(await readFile(erasureFile,'utf8')));
        if(revokeSessions)restored.exec('DELETE FROM sessions;');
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
  if (!['backup', 'restore'].includes(command) || !input || !output || (command==='backup'&&extra.length)) {
    throw new Error('Usage: node scripts/database.mjs <backup|restore> <source.sqlite> <new-target.sqlite> [--erasures FILE] [--revoke-sessions]');
  }
  const options={};
  while(extra.length){
    const flag=extra.shift();
    if(flag==='--revoke-sessions')options.revokeSessions=true;
    else if(flag==='--erasures'&&extra[0]&&!extra[0].startsWith('--'))options.erasureFile=extra.shift();
    else throw new Error('Invalid restore option.');
  }
  await copyDatabase(command, resolve(input), resolve(output), options);
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Target already exists. Choose a new file.' : error.message);
  process.exitCode = 1;
}
