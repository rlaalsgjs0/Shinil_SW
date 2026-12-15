import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DB_SCHEMA_VERSION = 3;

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

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > DB_SCHEMA_VERSION) {
    throw new Error(`Unsupported Teamtime database version ${version}. This app supports up to ${DB_SCHEMA_VERSION}.`);
  }
  if (version === DB_SCHEMA_VERSION) return;

  // Rebuilding referenced tables requires disabling FK enforcement outside the transaction.
  db.exec('PRAGMA foreign_keys=OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');
    const { user_version: lockedVersion } = db.prepare('PRAGMA user_version').get();
    if (lockedVersion > DB_SCHEMA_VERSION) {
      throw new Error(`Unsupported Teamtime database version ${lockedVersion}.`);
    }
    if (lockedVersion === 0) {
      initializeSchema(db);
      migrateNullableAuthors(db);
      db.exec("DELETE FROM idempotency WHERE scope='create'");
      if (db.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('Teamtime migration failed foreign key validation');
      }
      db.exec('PRAGMA user_version=1;');
    }
    if (lockedVersion < 2) {
      db.exec(`
        CREATE INDEX IF NOT EXISTS projects_open_invite_hash ON projects(invite_hash) WHERE invite_open=1;
        CREATE INDEX IF NOT EXISTS members_active_recovery_hash ON members(recovery_hash) WHERE active=1;
        CREATE TABLE IF NOT EXISTS project_requests(
          key_hash TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          payload_hash TEXT NOT NULL,
          retry_until INTEGER NOT NULL
        );
        PRAGMA user_version=2;
      `);
    }
    if (lockedVersion < 3) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS access_requests(
          key_hash TEXT PRIMARY KEY,
          payload_hash TEXT NOT NULL,
          member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          retry_until INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS access_requests_expiry ON access_requests(retry_until);
        PRAGMA user_version=3;
      `);
    }
    db.exec('COMMIT;');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK;');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys=ON;');
  }
}

function initializeSchema(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',goal_date TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Seoul',invite_hash TEXT NOT NULL,invite_open INTEGER NOT NULL DEFAULT 1,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),nickname TEXT NOT NULL COLLATE NOCASE,role TEXT NOT NULL CHECK(role IN ('owner','member')),recovery_hash TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,UNIQUE(project_id,nickname));
  CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES members(id),expires_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS schedules(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),member_id TEXT NOT NULL REFERENCES members(id),kind TEXT NOT NULL CHECK(kind IN ('weekly','date','sleep','avoid')),day INTEGER,date TEXT,start_min INTEGER NOT NULL,end_min INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('available','unavailable','avoid')),title TEXT NOT NULL DEFAULT '',color TEXT NOT NULL DEFAULT '#6b7280',share_title INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS date_exceptions(member_id TEXT NOT NULL REFERENCES members(id),date TEXT NOT NULL,PRIMARY KEY(member_id,date));
  CREATE TABLE IF NOT EXISTS availability_confirmations(id TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES members(id),start_date TEXT NOT NULL,end_date TEXT NOT NULL,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),parent_id TEXT REFERENCES tasks(id),creator_id TEXT REFERENCES members(id),lead_id TEXT REFERENCES members(id),title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',priority TEXT NOT NULL DEFAULT 'normal',start_date TEXT,target_date TEXT,due_date TEXT,estimate REAL,link TEXT NOT NULL DEFAULT '',position INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY,task_id TEXT NOT NULL REFERENCES tasks(id),member_id TEXT REFERENCES members(id),description TEXT NOT NULL DEFAULT '',estimate REAL,status TEXT NOT NULL DEFAULT 'todo',version INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL,updated_by TEXT REFERENCES members(id));
  CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),title TEXT NOT NULL,agenda TEXT NOT NULL DEFAULT '',start_at TEXT NOT NULL,end_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'confirmed',version INTEGER NOT NULL DEFAULT 1,created_by TEXT REFERENCES members(id),updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS meeting_attendees(meeting_id TEXT NOT NULL REFERENCES meetings(id),member_id TEXT NOT NULL REFERENCES members(id),PRIMARY KEY(meeting_id,member_id));
  CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,task_id TEXT NOT NULL REFERENCES tasks(id),member_id TEXT NOT NULL REFERENCES members(id),body TEXT NOT NULL,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES members(id),event_key TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,read_at TEXT,UNIQUE(member_id,event_key));
  CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),member_id TEXT REFERENCES members(id),entity TEXT NOT NULL,entity_id TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS preferences(member_id TEXT PRIMARY KEY REFERENCES members(id),data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS idempotency(scope TEXT NOT NULL,key TEXT NOT NULL,response TEXT NOT NULL,cookie TEXT,status INTEGER NOT NULL,PRIMARY KEY(scope,key));
  CREATE INDEX IF NOT EXISTS schedules_member ON schedules(member_id);
  CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id);
  CREATE INDEX IF NOT EXISTS notifications_member ON notifications(member_id);
  `);
}

// Existing databases require nullable author references before a member can
// be erased without deleting the team's shared tasks or meetings.
function migrateNullableAuthors(db) {
  const changes=[['tasks','creator_id'],['meetings','created_by']].filter(([table,column])=>db.prepare(`PRAGMA table_info(${table})`).all().find(x=>x.name===column)?.notnull);
  if(!changes.length)return;
  for(const [table,column] of changes){
    const sql=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table).sql;
    const indexes=db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL").all(table);
    const migrated=`${table}_author_migration`;
    const create=sql.replace(new RegExp(`CREATE TABLE(?: IF NOT EXISTS)? [\"\x60]?${table}[\"\x60]?`,'i'),`CREATE TABLE ${migrated}`).replace(new RegExp(`${column} TEXT NOT NULL`,'i'),`${column} TEXT`);
    if(create===sql||create.includes(`${column} TEXT NOT NULL`))throw Error('Author migration could not recognize table definition');
    db.exec(`${create}; INSERT INTO ${migrated} SELECT * FROM ${table}; DROP TABLE ${table}; ALTER TABLE ${migrated} RENAME TO ${table};`);
    for(const index of indexes)db.exec(index.sql);
  }
}
