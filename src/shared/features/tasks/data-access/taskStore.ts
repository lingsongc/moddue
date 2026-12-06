// One repository per page, so every screen shares its connection, save queue and change notifications.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createTaskRepository } from './taskRepository';

export const taskRepository = createTaskRepository(appDatabaseName, { connection: appDatabase });
