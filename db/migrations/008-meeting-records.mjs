export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS meeting_notes (
  meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE,
  minutes TEXT NOT NULL DEFAULT '',
  decisions TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL CHECK(version>=1),
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES members(id) ON DELETE SET NULL
 );
 CREATE TABLE IF NOT EXISTS meeting_followups (
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY(meeting_id,task_id)
 );
 CREATE INDEX IF NOT EXISTS meeting_followups_task ON meeting_followups(task_id);`);
}
