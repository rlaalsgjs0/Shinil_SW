import meetingCollaboration from './migrations/013-meeting-collaboration.mjs';
import projectProgressHistory from './migrations/012-project-progress-history.mjs';
import notificationSettings from './migrations/011-notification-settings.mjs';
import taskChecklists from './migrations/010-task-checklists.mjs';
import projectManagement from './migrations/009-project-management.mjs';
import meetingRecords from './migrations/008-meeting-records.mjs';
import taskDependencies from './migrations/007-task-dependencies.mjs';
import initialSchema from './migrations/001-initial-schema.mjs';
import projectRequests from './migrations/002-project-requests.mjs';
import accessRequests from './migrations/003-access-requests.mjs';
import availabilityRequests from './migrations/004-availability-requests.mjs';
import scheduleConstraints from './migrations/005-schedule-constraints.mjs';
import calendarQueryIndexes from './migrations/006-calendar-query-indexes.mjs';

const migrations=[initialSchema,projectRequests,accessRequests,availabilityRequests,scheduleConstraints,calendarQueryIndexes,taskDependencies,meetingRecords,projectManagement,taskChecklists,notificationSettings,projectProgressHistory,meetingCollaboration];
export const DB_SCHEMA_VERSION=migrations.length;

export function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > DB_SCHEMA_VERSION) {
    throw new Error(`Unsupported Teamtime database version ${version}. This app supports up to ${DB_SCHEMA_VERSION}.`);
  }
  if (version === DB_SCHEMA_VERSION) return;

  // Rebuilding referenced tables requires disabling FK enforcement outside the transaction.
  db.exec('PRAGMA foreign_keys=OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');
    const { user_version: lockedVersion } = db.prepare('PRAGMA user_version').get();
    if (lockedVersion > DB_SCHEMA_VERSION) {
      throw new Error(`Unsupported Teamtime database version ${lockedVersion}.`);
    }
    for(let index=lockedVersion;index<migrations.length;index++){
      migrations[index](db);
      db.exec(`PRAGMA user_version=${index+1};`);
    }
    db.exec('COMMIT;');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK;');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys=ON;');
  }
}
