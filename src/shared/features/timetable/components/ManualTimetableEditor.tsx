// Manual timetable editor shared by both views, grouping each module with its weekly classes in one expandable section.
import { useEffect, useRef, useState } from 'react';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { educationLevels } from '../../handbooks/educationLevels';
import { countLabel } from '../../../text/countLabel';
import { completeModuleDraft, hasOverlaps, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import { ModuleSection } from './ModuleSection';
import styles from './ManualTimetableEditor.module.css';

const blankModule = (): ModuleDraft => ({ id: crypto.randomUUID(), code: '', title: '', colour: null });

export function ManualTimetableEditor() {
  const [modules, setModules] = useState<ModuleDraft[]>(() => [blankModule()]);
  const [sessions, setSessions] = useState<SessionDraft[]>([]);
  const [openId, setOpenId] = useState<string | null>(() => modules[0].id);
  const [level, setLevel] = useState('university');
  const [timezone, setTimezone] = useState('Asia/Singapore');
  const [timezoneError, setTimezoneError] = useState<string | undefined>();
  const [error, setError] = useState<{ moduleId: string; message: string } | null>(null);
  const [newClassId, setNewClassId] = useState<string | null>(null);
  // A module id to focus after the next render, or 'add' for the Add another module button.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const toggles = useRef(new Map<string, HTMLButtonElement>());
  const addModuleButton = useRef<HTMLButtonElement>(null);
  const usesCodes = level === 'university';
  const hasColouredModule = modules.some(module => module.colour !== null);

  useEffect(() => {
    if (!focusTarget) return;
    (toggles.current.get(focusTarget) ?? addModuleButton.current)?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  const updateModule = (id: string, change: Partial<ModuleDraft>) => {
    setModules(items => items.map(item => item.id === id ? { ...item, ...change } : item));
    setError(null);
  };
  const completeModule = (id: string): boolean => {
    const result = completeModuleDraft(id, modules, sessions, usesCodes);
    if (result.error !== null) { setError({ moduleId: id, message: result.error }); return false; }
    updateModule(id, result.module);
    return true;
  };
  const toggleModule = (id: string) => {
    if (openId && !completeModule(openId)) return;
    setOpenId(current => current === id ? null : id);
    setNewClassId(null);
    setError(null);
  };
  const addModule = () => {
    if (openId && !completeModule(openId)) return;
    const module = blankModule();
    setModules(items => [...items, module]);
    setOpenId(module.id);
    setNewClassId(null);
    setFocusTarget(module.id);
  };
  const removeModule = (id: string) => {
    const index = modules.findIndex(item => item.id === id);
    const neighbour = modules[index + 1] ?? modules[index - 1];
    setModules(items => items.filter(item => item.id !== id));
    setSessions(items => items.filter(item => item.moduleId !== id));
    if (openId === id) setOpenId(null);
    setError(null);
    setFocusTarget(neighbour?.id ?? 'add');
  };
  const addClass = (moduleId: string) => {
    const id = crypto.randomUUID();
    setSessions(items => [...items, { id, moduleId, day: 'monday', start: 540, end: 600, location: '', type: '', group: '' }]);
    setNewClassId(id);
    setError(null);
  };
  const finishModule = (id: string) => {
    if (!completeModule(id)) return;
    setOpenId(null);
    setNewClassId(null);
    setFocusTarget(id);
  };

  return <div className={styles.editor}>
    <div className={styles.settings}>
      <Selector label="Education Level" options={educationLevels} selectedKey={level} isDisabled={hasColouredModule}
        onSelectionChange={value => { setLevel(String(value)); setError(null); }} />
      <TextField label="Timezone" value={timezone} isInvalid={Boolean(timezoneError)} errorMessage={timezoneError}
        onChange={value => { setTimezone(value); setTimezoneError(undefined); }} onBlur={() => {
          try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); setTimezoneError(undefined); }
          catch { setTimezoneError('Enter a valid timezone, such as Asia/Singapore.'); }
        }} />
    </div>
    <div className={styles.heading}><h2>Modules and classes</h2>
      <span>{countLabel(modules.length, 'module', 'modules')} · {countLabel(sessions.length, 'class', 'classes')} · Weekly</span>
    </div>
    {hasOverlaps(sessions) && <InlineNotice tone="warning">Some classes overlap.</InlineNotice>}
    <div className={styles.moduleList}>
      {modules.map((module, index) => <ModuleSection key={module.id} module={module} index={index}
        classes={sessions.filter(item => item.moduleId === module.id)} expanded={openId === module.id} usesCodes={usesCodes}
        error={error?.moduleId === module.id ? error.message : null} newClassId={newClassId}
        toggleRef={element => {
          if (element) toggles.current.set(module.id, element);
          else toggles.current.delete(module.id);
        }}
        onToggle={() => toggleModule(module.id)} onRemove={() => removeModule(module.id)}
        onChange={change => updateModule(module.id, change)} onDone={() => finishModule(module.id)}
        onAddClass={() => addClass(module.id)}
        onChangeClass={(id, change) => { setSessions(items => items.map(item => item.id === id ? { ...item, ...change } : item)); setError(null); }}
        onRemoveClass={id => { setSessions(items => items.filter(item => item.id !== id)); setError(null); }} />)}
    </div>
    <div><Button ref={addModuleButton} variant="tonal" icon={<Icon icon={Plus} />} onPress={addModule}>Add another module</Button></div>
    <p className={styles.localNote}>Draft only · Not saved</p>
  </div>;
}
