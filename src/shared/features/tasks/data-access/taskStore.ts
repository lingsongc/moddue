// One repository per page, so every screen shares its database, save queue and change notifications.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createTaskRepository } from './taskRepository';

export const taskRepository = createTaskRepository(appDatabaseName, { managedDatabase: appDatabase });
