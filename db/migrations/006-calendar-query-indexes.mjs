export default function migrateCalendarQueryIndexes(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS schedules_project ON schedules(project_id);
    CREATE INDEX IF NOT EXISTS confirmations_member_end ON availability_confirmations(member_id, end_date);
    CREATE INDEX IF NOT EXISTS meetings_project_start ON meetings(project_id, start_at);
    CREATE INDEX IF NOT EXISTS meetings_confirmed_project_end ON meetings(project_id, end_at)
      WHERE status='confirmed';
  `);
}
