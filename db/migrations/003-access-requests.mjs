// Persist the short-lived keys for replaying join and recovery responses.
export default function migrate(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS access_requests(
      key_hash TEXT PRIMARY KEY,
      payload_hash TEXT NOT NULL,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      retry_until INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS access_requests_expiry ON access_requests(retry_until);
  `);
}
