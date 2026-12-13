// Manual timetable editor shared by both views, grouping each module with its weekly classes in one expandable section.
// It edits the open Handbook's timetable: Done, or moving to another module, saves the module and its classes on this
// device, and deleting a saved module moves it to the bin with its contents after confirmation, and offers Restore.
import { useEffect, useRef, useState } from 'react';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ConfirmationDialog } from '../../../components/Dialog/Dialog';
import { countLabel } from '../../../text/countLabel';
import { ModuleDeletedError } from '../../../sync/liveRecords';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { CurrentHandbook, Editable } from '../../academic/data-access/academicRepository';
import type { ModuleRecord, SlotRecord } from '../../academic/domain/academicRecords';
import { completeModuleDraft, hasOverlaps, moduleDeletionMessage, moduleLabel, usesModuleCodes, classTypesFor, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import { canonicalTimeZone, moduleToRecord, recordToModule, sessionToSlot, slotToSession } from '../timetableRecords';
import { ModuleSection } from './ModuleSection';
import styles from './ManualTimetableEditor.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type EditorProps = { onCreateHandbook?: () => void; openModuleId?: string };
type Loaded = { status: 'loading' } | { status: 'failed' } | { status: 'no-handbook' } | { status: 'ready'; current: CurrentHandbook };

const blankModule = (): ModuleDraft => ({ id: crypto.randomUUID(), code: '', title: '', colour: null });
const loadError = 'Couldn’t open your timetable on this device. Reload to try again.';
const deletedError = 'This module was deleted. Restore it to save your changes.';
const saveError = 'Couldn’t save on this device. Your changes are still here. Check available storage and try again.';

export function ManualTimetableEditor({ onCreateHandbook, openModuleId }: EditorProps) {
  const academicText = useAcademicTerminology();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [modules, setModules] = useState<ModuleDraft[]>([]);
  const [sessions, setSessions] = useState<SessionDraft[]>([]);
  // The stored version of each saved module and class, keyed by record ID.
  const [savedModules, setSavedModules] = useState<Record<string, Editable<ModuleRecord>>>({});
  const [savedSlots, setSavedSlots] = useState<Record<string, Editable<SlotRecord>>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ module: ModuleDraft; message: string } | null>(null);
  const [deleted, setDeleted] = useState<{ id: string; label: string; failed: boolean } | null>(null);
  const [restoring, setRestoring] = useState(false);
  // Used until the timetable has classes; PRODUCT sets Asia/Singapore when no institution timezone is known.
  const [timezone, setTimezone] = useState('Asia/Singapore');
  const [timezoneError, setTimezoneError] = useState<string | undefined>();
  const [error, setError] = useState<{ moduleId: string; message: string; restorable?: boolean } | null>(null);
  const [newClassId, setNewClassId] = useState<string | null>(null);
  // A module id to focus after the next render, or 'add' for the Add another module button.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const toggles = useRef(new Map<string, HTMLButtonElement>());
  const addModuleButton = useRef<HTMLButtonElement>(null);
  const current = loaded.status === 'ready' ? loaded.current : null;
  const usesCodes = current ? usesModuleCodes(current.handbook.educationLevel) : false;
  const classTypes = current ? classTypesFor(current.handbook.educationLevel) : [];

  useEffect(() => {
    let active = true;
    academicRepository.loadTimetable().then(timetable => {
      if (!active) return;
      if (!timetable) { setLoaded({ status: 'no-handbook' }); return; }
      const drafts = timetable.modules.map(({ record }) => recordToModule(record));
      const first = drafts.length ? null : blankModule();
      setModules(first ? [first] : drafts);
      const requested = drafts.find(draft => draft.id === openModuleId)?.id ?? null;
      setOpenId(first?.id ?? requested);
      setFocusTarget(requested);
      setSessions(timetable.slots.map(({ record }) => slotToSession(record)));
      setSavedModules(Object.fromEntries(timetable.modules.map(item => [item.record.id, item])));
      setSavedSlots(Object.fromEntries(timetable.slots.map(item => [item.record.id, item])));
      if (timetable.slots[0]) setTimezone(timetable.slots[0].record.timezone);
      setLoaded({ status: 'ready', current: timetable });
    }, () => { if (active) setLoaded({ status: 'failed' }); });
    return () => { active = false; };
  }, [openModuleId]);

  useEffect(() => {
    if (!focusTarget) return;
    (toggles.current.get(focusTarget) ?? addModuleButton.current)?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  if (loaded.status === 'loading') return <p role="status">Loading your timetable…</p>;
  if (loaded.status === 'failed') return <InlineNotice tone="error">{loadError}</InlineNotice>;
  if (loaded.status === 'no-handbook') return <div className={styles.editor}>
    <InlineNotice tone="info">Create a Handbook before entering your timetable. Its classes are saved to that Handbook.</InlineNotice>
    {onCreateHandbook && <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>}
  </div>;

  const updateModule = (id: string, change: Partial<ModuleDraft>) => {
    setModules(items => items.map(item => item.id === id ? { ...item, ...change } : item));
    setError(null);
  };

  // Checks the module, then saves it with its classes; resolves to false when it couldn't, leaving the draft as it was.
  const saveModule = async (id: string): Promise<boolean> => {
    if (savingId) return false;
    const result = completeModuleDraft(id, modules, sessions, usesCodes);
    if (result.error !== null) { setError({ moduleId: id, message: result.error }); return false; }
    const zone = canonicalTimeZone(timezone);
    if (!zone) { setError({ moduleId: id, message: 'Enter a valid timezone, such as Asia/Singapore.' }); return false; }
    setTimezone(zone);
    const scope = { appDataId: current!.handbook.appDataId, handbookId: current!.handbook.id, timetableId: current!.timetable.id, timezone: zone };
    const classes = sessions.filter(item => item.moduleId === id);
    const record = moduleToRecord(result.module, scope);
    setSavingId(id);
    try {
      const saved = await academicRepository.saveModule({
        module: savedModules[id] ? { ...savedModules[id], record } : record,
        slots: classes.map(session => {
          const slot = sessionToSlot(session, scope);
          return savedSlots[session.id] ? { ...savedSlots[session.id], record: slot } : slot;
        }),
        removedSlots: Object.values(savedSlots).filter(slot => slot.record.moduleId === id && !classes.some(item => item.id === slot.record.id)),
      });
      updateModule(id, result.module);
      setSavedModules(items => ({ ...items, [id]: saved.module }));
      setSavedSlots(items => ({
        ...Object.fromEntries(Object.entries(items).filter(([, slot]) => slot.record.moduleId !== id)),
        ...Object.fromEntries(saved.slots.map(slot => [slot.record.id, slot])),
      }));
      return true;
    } catch (failure) {
      const restorable = failure instanceof ModuleDeletedError;
      setError({ moduleId: id, message: restorable ? deletedError : saveError, restorable });
      return false;
    } finally {
      setSavingId(null);
    }
  };
  const toggleModule = async (id: string) => {
    if (openId && openId !== id && !await saveModule(openId)) return;
    if (openId === id && !await saveModule(id)) return;
    setOpenId(openId === id ? null : id);
    setNewClassId(null);
    setError(null);
  };
  const addModule = async () => {
    if (openId && !await saveModule(openId)) return;
    const module = blankModule();
    setModules(items => [...items, module]);
    setOpenId(module.id);
    setNewClassId(null);
    setFocusTarget(module.id);
  };
  const dropModule = (id: string) => {
    const index = modules.findIndex(item => item.id === id);
    const neighbour = modules[index + 1] ?? modules[index - 1];
    setModules(items => items.filter(item => item.id !== id));
    setSessions(items => items.filter(item => item.moduleId !== id));
    if (openId === id) setOpenId(null);
    setError(null);
    setFocusTarget(neighbour?.id ?? 'add');
  };
  const labelOf = (module: ModuleDraft) => moduleLabel(module) || academicText('this module');
  const confirmDeletion = async (module: ModuleDraft) => {
    try {
      setDeleting({ module, message: moduleDeletionMessage(await academicRepository.moduleContents(module.id)) });
    } catch {
      setError({ moduleId: module.id, message: saveError });
    }
  };
  const deleteSavedModule = async (module: ModuleDraft) => {
    try {
      await academicRepository.deleteModule(savedModules[module.id]);
      setSavedModules(({ [module.id]: _, ...rest }) => rest);
      setSavedSlots(items => Object.fromEntries(Object.entries(items).filter(([, slot]) => slot.record.moduleId !== module.id)));
      dropModule(module.id);
      setDeleted({ id: module.id, label: moduleLabel(module) || academicText('Module'), failed: false });
    } catch {
      setError({ moduleId: module.id, message: saveError });
    }
  };
  // Adds back only the restored module and its classes, so other unfinished modules keep their changes.
  const restoreModule = async (id: string) => {
    if (restoring) return;
    setRestoring(true);
    try {
      await academicRepository.restoreModule(id);
      const timetable = await academicRepository.loadTimetable();
      const module = timetable?.modules.find(item => item.record.id === id);
      if (!timetable || !module) throw new Error('Restored module is missing');
      const slots = timetable.slots.filter(slot => slot.record.moduleId === id);
      setSavedModules(items => ({ ...items, [id]: module }));
      setSavedSlots(items => ({ ...items, ...Object.fromEntries(slots.map(slot => [slot.record.id, slot])) }));
      setModules(items => [...items, recordToModule(module.record)]);
      setSessions(items => [...items, ...slots.map(({ record }) => slotToSession(record))]);
      setDeleted(null);
      setFocusTarget(id);
    } catch {
      setDeleted(current => current && { ...current, failed: true });
    } finally {
      setRestoring(false);
    }
  };
  // The module was deleted elsewhere while it was open here: restores it, then saves what was entered.
  const restoreAndSave = async (id: string) => {
    if (savingId) return;
    try {
      setSavingId(id);
      await academicRepository.restoreModule(id);
    } catch {
      setError({ moduleId: id, message: saveError });
      return;
    } finally {
      setSavingId(null);
    }
    if (!await saveModule(id)) return;
    setError(null);
    setFocusTarget(id);
  };
  const addClass = (moduleId: string) => {
    const id = crypto.randomUUID();
    setSessions(items => [...items, { id, moduleId, day: 'monday', start: 540, end: 600, location: '', type: '', group: '' }]);
    setNewClassId(id);
    setError(null);
  };
  const finishModule = async (id: string) => {
    if (!await saveModule(id)) return;
    setOpenId(null);
    setNewClassId(null);
    setFocusTarget(id);
  };

  return <div className={styles.editor}>
    <div className={styles.settings}>
      <TextField label="Timezone" value={timezone} isInvalid={Boolean(timezoneError)} errorMessage={timezoneError}
        onChange={value => { setTimezone(value); setTimezoneError(undefined); }}
        onBlur={() => setTimezoneError(canonicalTimeZone(timezone) ? undefined : 'Enter a valid timezone, such as Asia/Singapore.')} />
    </div>
    <div className={styles.heading}><h2>{academicText('Modules')} and weekly timetable</h2>
      <span>{current!.handbook.name} · {countLabel(modules.length, academicText('module'), academicText('modules'))} · {countLabel(sessions.length, 'weekly class', 'weekly classes')} · Weekly</span>
    </div>
    {deleted && <InlineNotice tone={deleted.failed ? 'error' : 'info'} announcement={deleted.failed ? 'assertive' : 'polite'}
      action={<Button variant="plain" isDisabled={restoring} onPress={() => { void restoreModule(deleted.id); }}>Restore</Button>}>
      {deleted.failed ? `Couldn’t restore ${deleted.label}. Try again.` : `${deleted.label} moved to bin.`}
    </InlineNotice>}
    {hasOverlaps(sessions) && <InlineNotice tone="warning">Some classes overlap.</InlineNotice>}
    <div className={styles.moduleList}>
      {modules.map((module, index) => <ModuleSection key={module.id} module={module} index={index}
        classes={sessions.filter(item => item.moduleId === module.id)} expanded={openId === module.id} usesCodes={usesCodes} classTypes={classTypes}
        error={error?.moduleId === module.id ? error.message : null}
        onRestore={error?.moduleId === module.id && error.restorable ? () => { void restoreAndSave(module.id); } : undefined} newClassId={newClassId} saving={savingId === module.id}
        toggleRef={element => {
          if (element) toggles.current.set(module.id, element);
          else toggles.current.delete(module.id);
        }}
        onToggle={() => toggleModule(module.id)}
        onRemove={() => savedModules[module.id] ? void confirmDeletion(module) : dropModule(module.id)}
        onChange={change => updateModule(module.id, change)} onDone={() => finishModule(module.id)}
        onAddClass={() => addClass(module.id)}
        onChangeClass={(id, change) => { setSessions(items => items.map(item => item.id === id ? { ...item, ...change } : item)); setError(null); }}
        onRemoveClass={id => { setSessions(items => items.filter(item => item.id !== id)); setError(null); }} />)}
    </div>
    <div><Button ref={addModuleButton} variant="tonal" icon={<Plus size={16} />} onPress={addModule}>{academicText('Add another module')}</Button></div>
    <ConfirmationDialog isOpen={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }} isDestructive
      title={`Delete ${deleting ? labelOf(deleting.module) : academicText('module')}?`} confirmLabel="Delete"
      onConfirm={() => { if (deleting) void deleteSavedModule(deleting.module); }}>
      {deleting?.message}
    </ConfirmationDialog>
  </div>;
}
