import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { openDb, DB_SCHEMA_VERSION } from '../db.mjs';
import initialSchema from '../db/migrations/001-initial-schema.mjs';
import projectRequests from '../db/migrations/002-project-requests.mjs';
import accessRequests from '../db/migrations/003-access-requests.mjs';
import availabilityRequests from '../db/migrations/004-availability-requests.mjs';

const script = fileURLToPath(new URL('../scripts/database.mjs', import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

function createVersion4ScheduleDb(path) {
  const db = new DatabaseSync(path);
  for (const migration of [initialSchema, projectRequests, accessRequests, availabilityRequests]) migration(db);
  db.exec(`
    PRAGMA user_version=4;
    INSERT INTO projects(id,name,invite_hash,created_at) VALUES ('p','팀','hash','today');
    INSERT INTO members(id,project_id,nickname,role,recovery_hash,created_at)
      VALUES ('m','p','방장','owner','hash','today');
    INSERT INTO schedules VALUES ('overnight','p','m','sleep',1,NULL,1380,1860,
      'unavailable','취침','#abcdef',1,2,'today');
    INSERT INTO schedules VALUES ('date','p','m','date',NULL,'2028-02-29',30,1470,
      'available','당일 일정','#abcdef',0,1,'today');
    INSERT INTO date_exceptions VALUES ('m','2028-02-29');
  `);
  return db;
}

test('일정 제약 마이그레이션은 기존 일정·인덱스와 자정을 넘는 일정을 보존한다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'teamtime-schedule-schema-'));
  const path = join(directory, 'v4.sqlite');
  let db;
  try {
    db = createVersion4ScheduleDb(path);
    const before = db.prepare('SELECT * FROM schedules ORDER BY id').all();
    db.close();
    db = openDb(path);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, DB_SCHEMA_VERSION);
    assert.deepEqual(db.prepare('SELECT * FROM schedules ORDER BY id').all(), before);
    assert.equal(db.prepare('SELECT date FROM date_exceptions').get().date, '2028-02-29');
    assert.ok(db.prepare("PRAGMA index_info('schedules_member')").get());
    for (const name of ['schedules_project','confirmations_member_end','meetings_project_start','meetings_confirmed_project_end']) {
      assert.ok(db.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND name=?").get(name), name);
    }
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

    const insert = db.prepare(`INSERT INTO schedules
      (id,project_id,member_id,kind,day,date,start_min,end_min,status,created_at)
      VALUES (?,'p','m',?,?,?,?,?,'available','today')`);
    for (const [kind, day, date] of [
      ['date', null, null], ['date', 1, '2028-02-29'], ['date', null, '2027-02-29'],
      ['weekly', null, null], ['sleep', 7, null], ['avoid', 1, '2028-02-29'],
    ]) {
      assert.throws(() => insert.run('invalid', kind, day, date, 0, 60), /schedule_day/);
    }
    for (const [start, end] of [[-1, 60], [1440, 1500], [60, 60], [60, 59], [60, 1501], [0, 60.5]]) {
      assert.throws(() => insert.run('invalid', 'weekly', 0, null, start, end), /schedule_time/);
    }
    assert.throws(() => db.exec("UPDATE schedules SET day=7 WHERE id='overnight'"), /schedule_day/);
    assert.equal(insert.run('boundary', 'weekly', 6, null, 1439, 2879).changes, 1);
  } finally {
    if (db?.isOpen) db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('유효하지 않은 기존 일정은 ID와 위반 규칙을 보고하고 DB 버전과 행을 유지한다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'teamtime-schedule-invalid-'));
  const path = join(directory, 'v4.sqlite');
  let db;
  try {
    db = createVersion4ScheduleDb(path);
    db.exec("UPDATE schedules SET end_min=10 WHERE id='overnight'");
    const before = db.prepare('SELECT * FROM schedules ORDER BY id').all();
    db.close();
    assert.throws(() => openDb(path), /schedule overnight violates schedule_time/);
    db = new DatabaseSync(path);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
    assert.deepEqual(db.prepare('SELECT * FROM schedules ORDER BY id').all(), before);
    assert.ok(db.prepare("PRAGMA index_info('schedules_member')").get());
    assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='schedules_v5'").get(), undefined);
  } finally {
    if (db?.isOpen) db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('온라인 백업에 WAL의 데이터가 포함되고 복원 시 기존 파일을 덮어쓰지 않는다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'teamtime-backup-'));
  const live = join(directory, 'live.sqlite');
  const snapshot = join(directory, 'snapshot.sqlite');
  const restored = join(directory, 'restored.sqlite');
  const db = openDb(live);
  try {
    db.exec("INSERT INTO projects(id,name,invite_hash,created_at) VALUES ('project','백업 시점','hash','today')");
    assert.ok(statSync(live + '-wal').size > 0);
    const saved = cli('backup', live, snapshot);
    assert.equal(saved.status, 0, saved.stderr);

    db.exec("UPDATE projects SET name='백업 이후'");
    const recovered = cli('restore', snapshot, restored);
    assert.equal(recovered.status, 0, recovered.stderr);
    const duplicate = cli('restore', snapshot, restored);
    assert.equal(duplicate.status, 1);
    assert.match(duplicate.stderr, /Target already exists/);
    assert.equal(statSync(restored).mode & 0o777, 0o600);

    const copy = openDb(restored);
    try {
      assert.equal(copy.prepare('SELECT name FROM projects').get().name, '백업 시점');
      assert.equal(copy.prepare('PRAGMA user_version').get().user_version, DB_SCHEMA_VERSION);
      assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), []);
    } finally {
      copy.close();
    }
    assert.equal(db.prepare('SELECT name FROM projects').get().name, '백업 이후');
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('참조가 손상된 기존 DB는 버전을 올리지 않고 더 새로운 버전의 DB는 열지 않는다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'teamtime-schema-'));
  const path = join(directory, 'version.sqlite');
  try {
    const db = openDb(path);
    db.exec("PRAGMA foreign_keys=OFF; PRAGMA user_version=0; INSERT INTO date_exceptions VALUES ('missing','2026-12-15')");
    db.close();
    assert.throws(() => openDb(path), /foreign key validation/);
    const raw = new DatabaseSync(path);
    assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 0);
    raw.exec(`PRAGMA user_version=${DB_SCHEMA_VERSION+1}`);
    raw.close();
    assert.throws(() => openDb(path), /Unsupported Teamtime database version/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('버전 1을 올릴 때 프로젝트와 멤버를 유지하고 초대·복구 인덱스를 만든다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'teamtime-schema-v1-'));
  const path = join(directory, 'version.sqlite');
  let db;
  try {
    db = openDb(path);
    db.exec(`
      DROP TABLE project_requests;
      DROP INDEX projects_open_invite_hash;
      DROP INDEX members_active_recovery_hash;
      PRAGMA user_version=1;
      INSERT INTO projects(id,name,invite_hash,created_at) VALUES ('p','팀','invite-hash','today');
      INSERT INTO members(id,project_id,nickname,role,recovery_hash,created_at)
        VALUES ('m','p','방장','owner','recovery-hash','today');
    `);
    db.close();
    db = openDb(path);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, DB_SCHEMA_VERSION);
    assert.equal(db.prepare('SELECT name FROM projects').get().name, '팀');
    assert.equal(db.prepare('SELECT nickname FROM members').get().nickname, '방장');
    for (const [query, index] of [
      ["SELECT id FROM projects WHERE invite_open=1 AND invite_hash='invite-hash'", 'projects_open_invite_hash'],
      ["SELECT id FROM members WHERE active=1 AND recovery_hash='recovery-hash'", 'members_active_recovery_hash'],
    ]) {
      assert.ok(db.prepare('EXPLAIN QUERY PLAN '+query).all().some(row=>row.detail.includes(index)));
    }
  } finally {
    if(db?.isOpen)db.close();
    rmSync(directory, { recursive:true, force:true });
  }
});
