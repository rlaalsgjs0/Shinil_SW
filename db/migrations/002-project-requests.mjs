// Persist project creation retries and make active-code lookups indexable.
export default function migrate(db){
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
  `);
}
