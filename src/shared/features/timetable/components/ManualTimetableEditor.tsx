// Manual timetable editor shared by both views, grouping each module with its weekly classes in one expandable section.
// It edits the open Handbook's timetable: Done, or moving to another module, saves the module and its classes on this
// device, and deleting a saved module moves it to the bin with its contents after confirmation, and offers Restore.
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ConfirmationDialog } from '../../../components/Dialog/Dialog';
import { ModuleDeletedError } from '../../../sync/liveRecords';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { CurrentHandbook, Editable } from '../../academic/data-access/academicRepository';
import type { ModuleRecord, SlotRecord } from '../../academic/domain/academicRecords';
import { countLabel } from '../../../text/countLabel';
import { importParsingDraft, withoutModules, type ImportSources } from '../importParsingDraft';
import type { ParsingDraft } from '../parsingContract';
import { clearPendingParse, loadPendingParse, savePendingParse } from '../parsingStorage';
import { completeModuleDraft, classError, hasOverlaps, joinOvernight, splitOvernight, moduleDeletionMessage, moduleLabel, usesModuleCodes, type ModuleDraft, type ClassDraft } from '../timetableDraft';
import { canonicalTimeZone, moduleToRecord, recordToModule, classToSlot, slotToClass } from '../timetableRecords';
import { teachingWeekCount } from '../academicWeeks';
import { classTypesFor } from '../classTypes';
import { ModuleSection } from './ModuleSection';
import styles from './ManualTimetableEditor.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type EditorProps = { onCreateHandbook?: () => void; onUploadOrImport?: () => void; openModuleId?: string };
// What the last image import added and is still waiting for the user to save.
type Imported = { moduleIds: string[]; classIds: string[] };
type Loaded = { status: 'loading' } | { status: 'failed' } | { status: 'no-handbook' } | { status: 'ready'; current: CurrentHandbook };

const blankModule = (): ModuleDraft => ({ id: crypto.randomUUID(), code: '', title: '', colour: null });
const loadError = 'Couldn’t open your timetable on this device. Reload to try again.';
const deletedError = 'This module was deleted. Restore it to save your changes.';
const saveError = 'Couldn’t save on this device. Your changes are still here. Check available storage and try again.';

export function ManualTimetableEditor({ onCreateHandbook, onUploadOrImport, openModuleId }: EditorProps) {
  const academicText = useAcademicTerminology();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [modules, setModules] = useState<ModuleDraft[]>([]);
  const [classes, setClasses] = useState<ClassDraft[]>([]);
  // The stored version of each saved module and class, keyed by record ID.
  const [savedModules, setSavedModules] = useState<Record<string, Editable<ModuleRecord>>>({});
  const [savedSlots, setSavedSlots] = useState<Record<string, Editable<SlotRecord>>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [imported, setImported] = useState<Imported | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ module: ModuleDraft; message: string } | null>(null);
  const [deleted, setDeleted] = useState<{ id: string; label: string; failed: boolean } | null>(null);
  const [restoring, setRestoring] = useState(false);
  // Used until the timetable has classes; PRODUCT sets Asia/Singapore when no institution timezone is known.
  const [timezone, setTimezone] = useState('Asia/Singapore');
  const [error, setError] = useState<{ moduleId: string; message: string; classId?: string; restorable?: boolean } | null>(null);
  const [openClassId, setOpenClassId] = useState<string | null>(null);
  const [newClassId, setNewClassId] = useState<string | null>(null);
  // A module id to focus after the next render, or 'add' for the Add module button.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const toggles = useRef(new Map<string, HTMLButtonElement>());
  // The second slot of each class that runs past midnight, which the editor shows as one class, keyed by the first's ID.
  const nightSlots = useRef<Record<string, string>>({});
  // The stored draft still waiting for review, and which editor module each of its modules fed.
  const pendingImport = useRef<{ handbookId: string; draft: ParsingDraft; sources: ImportSources } | null>(null);
  const addModuleButton = useRef<HTMLButtonElement>(null);
  const current = loaded.status === 'ready' ? loaded.current : null;
  const usesCodes = current ? usesModuleCodes(current.handbook.educationLevel) : false;
  const classTypes = current ? classTypesFor(current.handbook.educationLevel, current.handbook.institution ?? null) : [];
  const weekCount = current ? teachingWeekCount(current.handbook) : 13;

  useEffect(() => {
    let active = true;
    academicRepository.loadTimetable().then(timetable => {
      if (!active) return;
      if (!timetable) { setLoaded({ status: 'no-handbook' }); return; }
      const drafts = timetable.modules.map(({ record }) => recordToModule(record));
      const savedClasses = timetable.slots.map(({ record }) => slotToClass(record));
      const weeksInTerm = teachingWeekCount(timetable.handbook);
      // An image read earlier and not yet saved comes back for review; one that adds nothing new was saved already.
      const stored = loadPendingParse(timetable.handbook.id);
      const result = stored ? importParsingDraft(stored, { level: timetable.handbook.educationLevel, institution: timetable.handbook.institution ?? null, modules: drafts, classes: savedClasses }) : null;
      const review = stored && result?.reviewIds.length ? result : null;
      if (stored && !review) clearPendingParse();
      pendingImport.current = stored && review ? { handbookId: timetable.handbook.id, draft: stored, sources: review.sources } : null;
      const everyModule = review ? [...drafts, ...review.modules] : drafts;
      const first = everyModule.length ? null : blankModule();
      setModules(first ? [first] : everyModule);
      const requested = drafts.find(draft => draft.id === openModuleId)?.id ?? review?.reviewIds[0] ?? null;
      setOpenId(first?.id ?? requested);
      setFocusTarget(requested);
      const shown = joinOvernight(review ? [...savedClasses, ...review.classes] : savedClasses, weeksInTerm);
      nightSlots.current = shown.partners;
      setClasses(shown.classes);
      setImported(review && { moduleIds: review.modules.map(item => item.id), classIds: review.classes.map(item => item.id) });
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

  // A module that was saved or removed no longer needs its image draft, so a reload doesn't bring back what was corrected.
  const settleImport = (id: string) => {
    const pending = pendingImport.current;
    const done = pending?.sources[id];
    if (!pending || !done) return;
    const { [id]: _, ...sources } = pending.sources;
    if (!Object.keys(sources).length) {
      pendingImport.current = null;
      clearPendingParse();
      setImported(null);
      return;
    }
    const draft = withoutModules(pending.draft, done);
    pendingImport.current = { ...pending, draft, sources };
    savePendingParse(pending.handbookId, draft);
  };

  // Checks the module, then saves it with its classes; resolves to false when it couldn't, leaving the draft as it was.
  const saveModule = async (id: string): Promise<boolean> => {
    if (savingId) return false;
    const nightId = (classDraft: ClassDraft) => () => nightSlots.current[classDraft.id] ??= crypto.randomUUID();
    const parts = (classDraft: ClassDraft) => splitOvernight(classDraft, nightId(classDraft), weekCount);
    const split = classes.flatMap(classDraft => classDraft.moduleId === id ? parts(classDraft) : [classDraft]);
    for (const classDraft of classes) if (classDraft.moduleId === id && parts(classDraft).length < 2) delete nightSlots.current[classDraft.id];
    const result = completeModuleDraft(id, modules, split, usesCodes);
    if (result.error !== null) {
      const invalidClass = classes.find(classDraft => classDraft.moduleId === id && parts(classDraft).some(part => classError(part, split, modules)));
      if (invalidClass) setOpenClassId(invalidClass.id);
      setError({ moduleId: id, message: result.error, classId: invalidClass?.id });
      return false;
    }
    const zone = canonicalTimeZone(timezone);
    if (!zone) { setError({ moduleId: id, message: 'Enter a valid timezone, such as Asia/Singapore.' }); return false; }
    setTimezone(zone);
    const scope = { appDataId: current!.handbook.appDataId, handbookId: current!.handbook.id, timetableId: current!.timetable.id, timezone: zone };
    const moduleClasses = split.filter(item => item.moduleId === id);
    const record = moduleToRecord(result.module, scope);
    setSavingId(id);
    try {
      const saved = await academicRepository.saveModule({
        module: savedModules[id] ? { ...savedModules[id], record } : record,
        slots: moduleClasses.map(classDraft => {
          const slot = classToSlot(classDraft, scope);
          return savedSlots[classDraft.id] ? { ...savedSlots[classDraft.id], record: slot } : slot;
        }),
        removedSlots: Object.values(savedSlots).filter(slot => slot.record.moduleId === id && !moduleClasses.some(item => item.id === slot.record.id)),
      });
      updateModule(id, result.module);
      setSavedModules(items => ({ ...items, [id]: saved.module }));
      setSavedSlots(items => ({
        ...Object.fromEntries(Object.entries(items).filter(([, slot]) => slot.record.moduleId !== id)),
        ...Object.fromEntries(saved.slots.map(slot => [slot.record.id, slot])),
      }));
      settleImport(id);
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
    setOpenClassId(null);
    setError(null);
  };
  const addModule = async () => {
    if (openId && !await saveModule(openId)) return;
    const module = blankModule();
    setModules(items => [...items, module]);
    setOpenId(module.id);
    setNewClassId(null);
    setOpenClassId(null);
    setFocusTarget(module.id);
  };
  const dropModule = (id: string) => {
    settleImport(id);
    const index = modules.findIndex(item => item.id === id);
    const neighbour = modules[index + 1] ?? modules[index - 1];
    setModules(items => items.filter(item => item.id !== id));
    setClasses(items => items.filter(item => item.moduleId !== id));
    if (openId === id) setOpenId(null);
    setError(null);
    setFocusTarget(neighbour?.id ?? 'add');
  };
  const unspecifiedWeeks = imported ? classes.filter(item => imported.classIds.includes(item.id) && !savedSlots[item.id] && !item.weeks).length : 0;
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
      const restored = joinOvernight(slots.map(({ record }) => slotToClass(record)), weekCount);
      Object.assign(nightSlots.current, restored.partners);
      setClasses(items => [...items, ...restored.classes]);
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
  // Removes the imported modules and classes the user hasn't saved, keeping anything already saved.
  const discardImport = () => {
    if (!imported) return;
    const keptModules = modules.filter(item => !imported.moduleIds.includes(item.id) || savedModules[item.id]);
    const fallback = keptModules.length ? null : blankModule();
    setModules(fallback ? [fallback] : keptModules);
    setClasses(items => items.filter(item => !imported.classIds.includes(item.id) || savedSlots[item.id]));
    setOpenId(fallback?.id ?? (keptModules.some(item => item.id === openId) ? openId : null));
    setNewClassId(null);
    setOpenClassId(null);
    setError(null);
    pendingImport.current = null;
    clearPendingParse();
    setImported(null);
  };
  const addClass = (moduleId: string) => {
    const id = crypto.randomUUID();
    setClasses(items => [...items, { id, moduleId, day: 'monday', start: 540, end: 600, location: '', type: '', group: '' }]);
    setNewClassId(id);
    setOpenClassId(id);
    setError(null);
  };
  const finishModule = async (id: string) => {
    if (!await saveModule(id)) return;
    setOpenId(null);
    setNewClassId(null);
    setOpenClassId(null);
    setFocusTarget(id);
  };

  return <div className={styles.editor}>
    {deleted && <InlineNotice tone={deleted.failed ? 'error' : 'info'} announcement={deleted.failed ? 'assertive' : 'polite'}
      action={<Button variant="text" expandTouchTarget isDisabled={restoring} onPress={() => { void restoreModule(deleted.id); }}>Restore</Button>}>
      {deleted.failed ? `Couldn’t restore ${deleted.label}. Try again.` : `${deleted.label} moved to bin.`}
    </InlineNotice>}
    {imported && <InlineNotice tone="info" title="Check your imported timetable"
      action={<Button variant="text" expandTouchTarget onPress={discardImport}>Discard</Button>}>
      {academicText('Open each module to check it, then press Done to save it.')}{unspecifiedWeeks > 0 && ` ${countLabel(unspecifiedWeeks, 'class', 'classes')} didn’t show which weeks ${unspecifiedWeeks === 1 ? 'it runs' : 'they run'}, so ${unspecifiedWeeks === 1 ? 'it is' : 'they are'} set to every week.`}
    </InlineNotice>}
    {hasOverlaps(classes) && <InlineNotice tone="warning">Some classes overlap.</InlineNotice>}
    <div className={styles.moduleList}>
      {modules.map((module, index) => <ModuleSection key={module.id} module={module} index={index}
        classes={classes.filter(item => item.moduleId === module.id)} expanded={openId === module.id} usesCodes={usesCodes} classTypes={classTypes} weekCount={weekCount}
        error={error?.moduleId === module.id ? error : null}
        onRestore={error?.moduleId === module.id && error.restorable ? () => { void restoreAndSave(module.id); } : undefined} newClassId={newClassId} openClassId={openClassId}
        onToggleClass={id => setOpenClassId(current => current === id ? null : id)} saving={savingId === module.id}
        toggleRef={element => {
          if (element) toggles.current.set(module.id, element);
          else toggles.current.delete(module.id);
        }}
        onToggle={() => toggleModule(module.id)}
        onRemove={() => savedModules[module.id] ? void confirmDeletion(module) : dropModule(module.id)}
        onChange={change => updateModule(module.id, change)} onDone={() => finishModule(module.id)}
        onAddClass={() => addClass(module.id)}
        onChangeClass={(id, change) => { setClasses(items => items.map(item => item.id === id ? { ...item, ...change } : item)); setError(null); }}
        onRemoveClass={id => { setClasses(items => items.filter(item => item.id !== id)); setError(null); }} />)}
    </div>
    <div className={styles.addRow}>
      <Button ref={addModuleButton} variant="tonal" icon={<Plus size={16} />} onPress={addModule}>{academicText('Add module')}</Button>
      {onUploadOrImport && <Button variant="plain" icon={<ImagePlus size={16} />} onPress={onUploadOrImport}>Upload or import</Button>}
    </div>
    <ConfirmationDialog isOpen={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }} isDestructive
      title={`Delete ${deleting ? labelOf(deleting.module) : academicText('module')}?`} confirmLabel="Delete"
      onConfirm={() => { if (deleting) void deleteSavedModule(deleting.module); }}>
      {deleting?.message}
    </ConfirmationDialog>
  </div>;
}
