// One academic repository per page, sharing the app database and its change notifications.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createAcademicRepository } from './academicRepository';

export const academicRepository = createAcademicRepository(appDatabaseName, { managedDatabase: appDatabase });
