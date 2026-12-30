// The app-wide annotation repository, sharing the page's database, and the changes the sync status listens for.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createAnnotationRepository, onAnnotationsSaved } from './annotationRepository';

export const annotationRepository = createAnnotationRepository(appDatabaseName, { managedDatabase: appDatabase });
export const onAnnotationChange = (listener: () => void) => onAnnotationsSaved(appDatabaseName, listener);
