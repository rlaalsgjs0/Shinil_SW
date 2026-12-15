// Keep the team's current submission period separate from individual confirmations.
export default function migrate(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS availability_requests(
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      CHECK(start_date <= end_date)
    );
  `);
}
