// One academic repository per page, sharing the app database connection and its change notifications.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createAcademicRepository } from './academicRepository';

export const academicRepository = createAcademicRepository(appDatabaseName, { connection: appDatabase });
