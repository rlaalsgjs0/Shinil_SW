export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS meeting_responses (
  meeting_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','accepted','tentative','declined')),
  version INTEGER NOT NULL CHECK(version>=1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(meeting_id,member_id),
  FOREIGN KEY(meeting_id,member_id) REFERENCES meeting_attendees(meeting_id,member_id) ON DELETE CASCADE
 );
 CREATE TABLE IF NOT EXISTS meeting_agenda_items (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 150),
  status TEXT NOT NULL CHECK(status IN ('pending','discussed','decided')),
  decision TEXT NOT NULL DEFAULT '',
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  version INTEGER NOT NULL CHECK(version>=1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS meeting_agenda_meeting ON meeting_agenda_items(meeting_id,created_at,id);`);
}
