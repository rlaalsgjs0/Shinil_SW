export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS notification_settings (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  PRIMARY KEY(member_id,type)
 );
 CREATE INDEX IF NOT EXISTS notifications_history ON notifications(member_id,created_at DESC,id DESC);`);
}
