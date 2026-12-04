import type { TaskEditRequest } from '../../src/sync/taskAuthoring';
import { scope, uuid, values } from './fixtures';

export const localIdentity = { ...scope, deviceId: uuid(901) };
export const createRequest = (n = 10, entityId = 'task'): TaskEditRequest => ({ opId: uuid(n), entityId, kind: 'create', values: { ...values } });
