export default function migrate(db){
 db.exec(`CREATE TABLE IF NOT EXISTS task_dependencies (
 task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 predecessor_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 PRIMARY KEY(task_id,predecessor_id), CHECK(task_id<>predecessor_id)
 );
 CREATE INDEX IF NOT EXISTS task_dependencies_predecessor ON task_dependencies(predecessor_id);`);
}
