import { authorTaskOperation, createAuthoringState, receiveAuthoredOperation, restoreAuthoringState,
  type AuthoringSnapshot, type AuthoringState, type StreamIdentity, type TaskEditRequest } from '../../src/sync/taskAuthoring';
import { scope, uuid } from './fixtures';
import { replicas, type Replica } from './simulation';

export type Fault = 'before-commit' | 'after-commit';
export type MetadataStore = ReturnType<typeof createMetadataStore>;

export function createMetadataSimulation() {
  const store = createMetadataStore(), trace: string[] = [];
  const identities: Record<Replica, StreamIdentity> = {
    a: { ...scope, deviceId: uuid(901) }, b: { ...scope, deviceId: uuid(902) }, c: { ...scope, deviceId: uuid(903) },
  };
  for (const replica of replicas) store.initialise(identities[replica]);
  return {
    identities, trace,
    restart(replica: Replica): AuthoringState {
      trace.push(`restart ${replica}`);
      return store.restart(identities[replica]);
    },
    submit(replica: Replica, request: TaskEditRequest, wallTime: string, fault?: Fault): Promise<string> {
      trace.push(`submit ${replica} ${request.opId} ${request.entityId} ${wallTime} ${fault ?? 'ok'}`);
      return store.submit(identities[replica], request, wallTime, fault);
    },
    receive(replica: Replica, raw: string, wallTime: string, fault?: Fault): Promise<void> {
      trace.push(`receive ${replica} ${JSON.parse(raw).opId} ${wallTime} ${fault ?? 'ok'}`);
      return store.receive(identities[replica], raw, wallTime, fault);
    },
  };
}

// Images contain complete unpruned history, immutable request receipts, pending IDs,
// observation clocks and allocator metadata. Atomic replacement and serialization
// below are premises of this simulator, not evidence of disk or browser lock behaviour.
export function createMetadataStore() {
  const images = new Map<string, string>();
  const tails = new Map<string, Promise<unknown>>();
  const key = (identity: StreamIdentity) => JSON.stringify([identity.deviceId, identity.appDataId, identity.generation]);
  const encode = (state: AuthoringState) => JSON.stringify({ version: 1, completeHistory: true, state } satisfies AuthoringSnapshot);
  const readImage = (identity: StreamIdentity) => images.get(key(identity)) ?? null;
  const restart = (identity: StreamIdentity) => {
    const image = readImage(identity);
    if (image === null) throw new Error('recovery-required');
    return restoreAuthoringState(JSON.parse(image), identity);
  };
  function transaction<T>(identity: StreamIdentity, action: (state: AuthoringState) => { state: AuthoringState; value: T }, fault?: Fault): Promise<T> {
    const streamKey = key(identity);
    const pending = (tails.get(streamKey) ?? Promise.resolve()).then(() => {
      const { state, value } = action(restart(identity));
      if (fault === 'before-commit') throw new Error('before-commit');
      images.set(streamKey, encode(state));
      if (fault === 'after-commit') throw new Error('after-commit');
      return value;
    });
    tails.set(streamKey, pending.catch(() => undefined));
    return pending;
  }
  return {
    initialise(identity: StreamIdentity): void {
      if (images.has(key(identity))) throw new Error('stream-exists');
      images.set(key(identity), encode(createAuthoringState(identity)));
    },
    readImage, restart,
    submit(identity: StreamIdentity, request: TaskEditRequest, wallTime: string, fault?: Fault): Promise<string> {
      // The call owns its request before queueing: later caller mutation is not a new edit.
      const captured = structuredClone(request);
      return transaction(identity, state => {
        const result = authorTaskOperation(state, captured, wallTime);
        return { state: result.state, value: result.raw };
      }, fault);
    },
    receive(identity: StreamIdentity, raw: string, wallTime: string, fault?: Fault): Promise<void> {
      return transaction(identity, state => ({ state: receiveAuthoredOperation(state, raw, wallTime), value: undefined }), fault);
    },
  };
}
