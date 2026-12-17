export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS project_progress_history (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  progress REAL CHECK(progress IS NULL OR progress BETWEEN 0 AND 1),
  total INTEGER NOT NULL CHECK(total>=0),
  completed INTEGER NOT NULL CHECK(completed>=0 AND completed<=total),
  PRIMARY KEY(project_id,date)
 );`);
}
