const scheduleDay = `
  (kind = 'date' AND day IS NULL
    AND date IS NOT NULL
    AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    AND date(date, '+0 days') IS date)
  OR
  (kind IN ('weekly', 'sleep', 'avoid') AND date IS NULL
    AND typeof(day) = 'integer' AND day BETWEEN 0 AND 6)
`;

const scheduleTime = `
  typeof(start_min) = 'integer' AND start_min BETWEEN 0 AND 1439
  AND typeof(end_min) = 'integer' AND end_min > start_min
  AND end_min - start_min <= 1440
`;

export default function migrateScheduleConstraints(db) {
  const invalid = db.prepare(`
    SELECT id, CASE WHEN NOT (${scheduleDay}) THEN 'schedule_day' ELSE 'schedule_time' END AS rule
    FROM schedules
    WHERE NOT (${scheduleDay}) OR NOT (${scheduleTime})
    LIMIT 1
  `).get();
  if (invalid) {
    throw new Error(`Teamtime schedule migration failed: schedule ${invalid.id} violates ${invalid.rule}`);
  }

  const schemaObjects = db.prepare(`
    SELECT sql FROM sqlite_schema
    WHERE tbl_name = 'schedules' AND type IN ('index', 'trigger') AND sql IS NOT NULL
    ORDER BY type, name
  `).all();

  db.exec(`
    CREATE TABLE schedules_v5 (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id),
      member_id TEXT NOT NULL REFERENCES members(id),
      kind TEXT NOT NULL CHECK(kind IN ('weekly', 'date', 'sleep', 'avoid')),
      day INTEGER,
      date TEXT,
      start_min INTEGER NOT NULL,
      end_min INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('available', 'unavailable', 'avoid')),
      title TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#6b7280',
      share_title INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      CONSTRAINT schedule_day CHECK(${scheduleDay}),
      CONSTRAINT schedule_time CHECK(${scheduleTime})
    );
    INSERT INTO schedules_v5 (
      id, project_id, member_id, kind, day, date, start_min, end_min,
      status, title, color, share_title, version, created_at
    ) SELECT
      id, project_id, member_id, kind, day, date, start_min, end_min,
      status, title, color, share_title, version, created_at
    FROM schedules;
    DROP TABLE schedules;
    ALTER TABLE schedules_v5 RENAME TO schedules;
  `);
  for (const { sql } of schemaObjects) db.exec(sql);

  if (db.prepare('PRAGMA foreign_key_check(schedules)').get()) {
    throw new Error('Teamtime schedule migration failed foreign key validation');
  }
}
