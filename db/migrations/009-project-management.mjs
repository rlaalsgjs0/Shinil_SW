export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS project_lifecycle (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('active','completed','archived')),
  updated_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS project_milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 150),
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','doing','done')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS project_milestones_project ON project_milestones(project_id,due_date,id);`);
}
