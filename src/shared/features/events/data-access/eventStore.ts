// One event repository per page, sharing the app's database and change notifications.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createEventRepository } from './eventRepository';

export const eventRepository = createEventRepository(appDatabaseName, { managedDatabase: appDatabase });
