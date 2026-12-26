// The seed page's script: fills this browser's local database with the sample data and reports what happened.
import { today } from '@internationalized/date';
import { appDatabase, appDatabaseName } from '../src/shared/data/appDatabase';
import { sampleHandbookName, seedSampleData } from './sampleData';

const status = document.getElementById('status')!;
const open = document.getElementById('open')!;

seedSampleData(appDatabase, appDatabaseName, today('Asia/Singapore')).then(
  result => {
    status.textContent = result === 'added' ? 'Sample data added.' : `“${sampleHandbookName}” is already here; nothing changed.`;
    // Shown only now, so leaving the page can't cut the run short.
    open.hidden = false;
  },
  error => { status.textContent = `Seeding failed: ${error instanceof Error ? error.message : String(error)}. Clear this site’s data before trying again.`; },
);
