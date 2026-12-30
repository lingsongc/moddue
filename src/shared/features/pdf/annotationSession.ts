// Keeps an open PDF's page and its stored annotations the same: saves what the person does, one action after another, and
// shows what other tabs and devices changed.
import { RecordDeletedError } from '../../sync/liveRecords';
import type { AnnotationChange } from './data-access/annotationRepository';
import { annotationFieldsSchema, type AnnotationFields, type AnnotationRecord } from './domain/annotation';
import type { AnnotationView } from './engine/annotationView';

export interface AnnotationSessionStore {
  read(): Promise<{ records: readonly AnnotationRecord[]; isPdfDeleted: boolean }>;
  save(changes: readonly AnnotationChange[], requestId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
  /** Tells the rest of the app, once, that this PDF's annotations changed. */
  announce(): void;
}

export type AnnotationSessionState = {
  /** save: an action couldn't be saved; read: the stored annotations couldn't be read. */
  problem: 'save' | 'read' | null;
  unsaved: boolean;
  isPdfDeleted: boolean;
};

export interface AnnotationSession {
  state(): AnnotationSessionState;
  /** Hears a new state or new records. */
  subscribe(listener: () => void): () => void;
  /** The annotations as the page shows them, without ones still empty. The same array until they change. */
  records(): readonly AnnotationRecord[];
  /** The comment whose text is open for editing: changes to it from elsewhere wait, but its deletion doesn't. */
  setEditing(id: string | null): void;
  retry(): void;
  /** Saves typed text now instead of after its pause. */
  flush(): void;
  /** Resolves once nothing more can be saved without the person's help. */
  settled(): Promise<void>;
  /** Stops following other tabs and devices, and resolves after trying to save what is waiting. */
  close(): Promise<void>;
}

type Action = { changes: AnnotationChange[]; ids: Set<string>; requestId: string; hasFailed: boolean };

/** How long typing in a text box pauses before it is saved. */
const typingPause = 1000;

const fieldNames = Object.keys(annotationFieldsSchema.entries) as (keyof AnnotationFields)[];
const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
// Records from other devices can list a position's parts in another order.
const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted) : value !== null && typeof value === 'object'
  ? Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([name, part]) => [name, sorted(part)]) : value;
const changedFields = (from: AnnotationRecord, to: AnnotationRecord): Partial<AnnotationFields> =>
  Object.fromEntries(fieldNames.filter(name => !sameValue(from[name], to[name])).map(name => [name, to[name]]));
/** Still empty: made but not yet typed in, or cleared. It is never stored. */
const isEmpty = ({ kind, text }: AnnotationRecord) => (kind === 'comment' || kind === 'textBox') && !text.trim();
const isSame = (a: AnnotationRecord | undefined, b: AnnotationRecord) => a !== undefined && Object.keys(changedFields(a, b)).length === 0;

export function openAnnotationSession(view: AnnotationView, store: AnnotationSessionStore): AnnotationSession {
  /** What the page shows. The person's changes are worked out against this, so a waiting change from elsewhere isn't undone. */
  const shown = new Map<string, AnnotationRecord>();
  /** Annotations the person deleted here, which undo can bring back. */
  const deletedHere = new Map<string, AnnotationRecord>();
  const deletedElsewhere = new Set<string>();
  /** Changed by the person while new records were being put on the page. */
  const touched = new Set<string>();
  /** Text boxes being typed in, whose latest text waits for a pause. */
  const typed = new Map<string, { annotation: AnnotationRecord; timer: ReturnType<typeof setTimeout> | undefined }>();
  /** New annotations with no text yet. */
  const empty = new Map<string, AnnotationRecord>();
  const listeners = new Set<() => void>();
  let records: readonly AnnotationRecord[] = [];
  let editing: string | null = null;
  let actions: Action[] = [];
  let state: AnnotationSessionState = { problem: null, unsaved: false, isPdfDeleted: false };
  let mustRead = true, readFailed = false, hasSaved = false, isPdfDeleted = false, isClosed = false;
  let running: Promise<void> | null = null;

  const publish = () => {
    const now = [...shown.values()];
    const sameRecords = now.length === records.length && now.every((record, index) => record === records[index]);
    if (!sameRecords) records = now;
    const next: AnnotationSessionState = { isPdfDeleted, unsaved: actions.length > 0 || typed.size > 0,
      // While the PDF is deleted nothing can be saved, and that is what the person needs to know.
      problem: isPdfDeleted ? null : actions.some(action => action.hasFailed) ? 'save' : readFailed ? 'read' : null };
    const sameState = sameValue(state, next);
    if (sameState && sameRecords) return;
    if (!sameState) state = next;
    listeners.forEach(listener => listener());
  };

  const setPdfDeleted = (deleted: boolean) => {
    if (deleted !== isPdfDeleted && !isClosed) view.allowEditing(!deleted);
    isPdfDeleted = deleted;
  };

  // An action waits behind an earlier one for the same annotation, so a failed one holds up nothing else.
  const nextAction = () => isPdfDeleted ? undefined : actions.find((action, index) => !action.hasFailed
    && !actions.slice(0, index).some(earlier => [...earlier.ids].some(id => action.ids.has(id))));

  const save = async (action: Action) => {
    try {
      await store.save(action.changes, action.requestId);
      actions = actions.filter(other => other !== action);
      hasSaved = mustRead = true;
    } catch (error) {
      if (error instanceof RecordDeletedError) setPdfDeleted(true);
      else action.hasFailed = true;
    }
  };

  const read = async () => {
    try {
      const { records, isPdfDeleted: deleted } = await store.read();
      readFailed = false;
      setPdfDeleted(deleted);
      if (isClosed) return;
      const busy = view.busy();
      const waits = (id: string) => busy.has(id) || typed.has(id) || actions.some(action => action.ids.has(id));
      const stored = new Set(records.map(record => record.id));
      const put = records.filter(record => !waits(record.id) && record.id !== editing && !isSame(shown.get(record.id), record));
      const remove = [...shown.keys()].filter(id => !stored.has(id) && !waits(id));
      if (put.length === 0 && remove.length === 0) return;
      touched.clear();
      await view.show({ put, remove });
      for (const record of put) {
        if (touched.has(record.id)) continue;
        shown.set(record.id, record);
        deletedHere.delete(record.id);
        deletedElsewhere.delete(record.id);
      }
      for (const id of remove) {
        if (touched.has(id)) continue;
        shown.delete(id);
        deletedElsewhere.add(id);
      }
    } catch { readFailed = true; }
  };

  const run = () => {
    running ??= (async () => {
      // Lets every part of one change, and the caller, finish first.
      await null;
      for (;;) {
        const action = nextAction();
        if (action) await save(action);
        else if (mustRead && !isClosed) {
          mustRead = false;
          await read();
        } else break;
        publish();
      }
    })().finally(() => {
      running = null;
      // Something can arrive between the last look and here.
      if (nextAction() || (mustRead && !isClosed)) run();
      else if (isClosed && hasSaved) {
        hasSaved = false;
        store.announce();
      }
    });
  };
  const refresh = () => { mustRead = true; run(); };

  const changesFor = (id: string, reported: AnnotationRecord | null): AnnotationChange[] => {
    const before = shown.get(id);
    touched.add(id);
    empty.delete(id);
    if (reported && isEmpty(reported)) empty.set(id, reported);
    const annotation = reported && isEmpty(reported) ? null : reported;
    if (!annotation) {
      if (!before) return [];
      shown.delete(id);
      deletedHere.set(id, before);
      return [{ kind: 'delete', id }];
    }
    shown.set(id, annotation);
    // Undo can put back an annotation another device deleted. It stays deleted, so the next read takes it off the page.
    if (!before && deletedElsewhere.has(id)) { mustRead = true; return []; }
    const deleted = deletedHere.get(id);
    deletedHere.delete(id);
    const from = before ?? deleted;
    if (!from) return [{ kind: 'create', record: annotation }];
    const fields = changedFields(from, annotation);
    return [...deleted ? [{ kind: 'restore', id } as const] : [], ...Object.keys(fields).length > 0 ? [{ kind: 'patch', id, fields } as const] : []];
  };

  const act = (changed: readonly { id: string; annotation: AnnotationRecord | null }[]) => {
    const changes = changed.flatMap(({ id, annotation }) => changesFor(id, annotation));
    if (changes.length > 0) {
      actions.push({ changes, ids: new Set(changes.map(change => change.kind === 'create' ? change.record.id : change.id)), requestId: crypto.randomUUID(), hasFailed: false });
    }
    publish();
    run();
  };
  const takeTyped = (id: string) => {
    const held = typed.get(id);
    clearTimeout(held?.timer);
    typed.delete(id);
    return held?.annotation;
  };
  const flush = () => {
    for (const id of [...typed.keys()]) act([{ id, annotation: takeTyped(id)! }]);
  };
  /** Whether this only adds to the text of a box still being typed in. */
  const isTyping = (id: string, annotation: AnnotationRecord | null): annotation is AnnotationRecord => {
    const before = typed.get(id)?.annotation ?? shown.get(id) ?? empty.get(id);
    return !isClosed && annotation?.kind === 'textBox' && before !== undefined && view.busy().has(id)
      && Object.keys(changedFields(before, annotation)).join() === 'text';
  };

  // Never stopped, because the library can report the last edit just after the viewer closes.
  view.onChange(changed => {
    const finished = changed.filter(({ id, annotation }) => {
      const typing = isTyping(id, annotation);
      takeTyped(id);
      // A box cleared of its text may be about to get new text, so it waits until typing ends.
      if (typing) typed.set(id, { annotation, timer: isEmpty(annotation) ? undefined : setTimeout(() => act([{ id, annotation: takeTyped(id)! }]), typingPause) });
      return !typing;
    });
    if (finished.length > 0) act(finished); else publish();
  });
  const stops = [view.onIdle(() => { flush(); refresh(); }), store.subscribe(refresh)];
  run();

  const settled = async () => {
    flush();
    while (running) await running;
  };
  return {
    state: () => state,
    records: () => records,
    setEditing(id) {
      editing = id;
      refresh();
    },
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retry() {
      flush();
      for (const action of actions) action.hasFailed = false;
      readFailed = false;
      publish();
      refresh();
    },
    settled,
    async close() {
      flush();
      isClosed = true;
      stops.forEach(stop => stop());
      run();
      await settled();
    },
  };
}
