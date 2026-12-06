// Manual timetable editor grouping each module with its weekly classes in one expandable section.
import { useRef, useState, type FormEvent } from 'react';
import { Plus, ChevronDown, ChevronUp, Check, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { assignModuleColour, moduleColours, hasOverlaps, moduleSetupError, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import { ManualClassFields } from './ManualClassFields';
import styles from './ManualTimetablePage.module.css';

const levels = [{ id: 'university', label: 'University' }, { id: 'secondary', label: 'Secondary school' }, { id: 'jc', label: 'Junior college' }];
const blankModule = (): ModuleDraft => ({ id: crypto.randomUUID(), code: '', title: '', colour: moduleColours[0].id });
const moduleLabel = (module: ModuleDraft) => module.code || module.title;
const dayLabel = (day: string) => day.charAt(0).toUpperCase() + day.slice(1);
const timeLabel = (minutes: number) => Number.isFinite(minutes) ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}` : '—';

export function ManualTimetablePage() {
  const [modules, setModules] = useState<ModuleDraft[]>(() => [blankModule()]);
  const [sessions, setSessions] = useState<SessionDraft[]>([]);
  const [openId, setOpenId] = useState<string | null>(() => modules[0].id);
  const [assigned, setAssigned] = useState<string[]>([]);
  const [level, setLevel] = useState('university');
  const [timezone, setTimezone] = useState('Asia/Singapore');
  const [timezoneError, setTimezoneError] = useState<string | undefined>();
  const [error, setError] = useState<{ moduleId: string; message: string } | null>(null);
  const moduleList = useRef<HTMLDivElement>(null);
  const usesCodes = level === 'university';
  const validSessions = sessions.filter(session => Number.isFinite(session.start) && Number.isFinite(session.end) && session.start < session.end);
  const updateModule = (id: string, change: Partial<ModuleDraft>) => {
    setModules(items => items.map(item => item.id === id ? { ...item, ...change } : item));
    setError(null);
  };
  const completeModule = (id: string): boolean => {
    const module = modules.find(item => item.id === id)!;
    const candidate = { ...module, code: usesCodes ? module.code.trim() : '', title: module.title.trim() };
    const problem = moduleSetupError(candidate, modules, sessions, usesCodes);
    if (problem) { setError({ moduleId: id, message: problem }); return false; }
    if (!assigned.includes(id) || !moduleColours.some(colour => colour.id === candidate.colour)) {
      candidate.colour = assignModuleColour(moduleLabel(candidate), modules.filter(item => assigned.includes(item.id)));
      setAssigned(items => items.includes(id) ? items : [...items, id]);
    }
    updateModule(id, candidate);
    return true;
  };
  const focusModule = (id: string) => requestAnimationFrame(() => {
    moduleList.current?.querySelector<HTMLButtonElement>(`[aria-controls="module-${id}"]`)?.focus();
  });
  const toggleModule = (id: string) => {
    if (openId && !completeModule(openId)) return;
    setOpenId(current => current === id ? null : id);
    setError(null);
  };
  const addModule = () => {
    if (openId && !completeModule(openId)) return;
    const module = blankModule();
    setModules(items => [...items, module]);
    setOpenId(module.id);
    focusModule(module.id);
  };
  const removeModule = (id: string) => {
    setModules(items => items.filter(item => item.id !== id));
    setSessions(items => items.filter(item => item.moduleId !== id));
    setAssigned(items => items.filter(item => item !== id));
    if (openId === id) setOpenId(null);
    setError(null);
    requestAnimationFrame(() => moduleList.current?.querySelector<HTMLButtonElement>('button')?.focus());
  };
  const addClass = (moduleId: string) => {
    const id = crypto.randomUUID();
    setSessions(items => [...items, { id, moduleId, day: 'monday', start: 540, end: 600, location: '', type: '', group: '' }]);
    setError(null);
    requestAnimationFrame(() => moduleList.current?.querySelector<HTMLButtonElement>(`#class-${id} button[aria-haspopup="listbox"]`)?.focus());
  };
  const finishModule = (event: FormEvent, id: string) => {
    event.preventDefault();
    if (!completeModule(id)) return;
    setOpenId(null);
    focusModule(id);
  };

  return <div className={styles.page}>
    <div className={styles.settings}>
      <Selector label="Education Level" options={levels} selectedKey={level} isDisabled={assigned.length > 0}
        onSelectionChange={value => { setLevel(String(value)); setError(null); }} />
      <TextField label="Timezone" value={timezone} isInvalid={Boolean(timezoneError)} errorMessage={timezoneError}
        onChange={value => { setTimezone(value); setTimezoneError(undefined); }} onBlur={() => {
          try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); setTimezoneError(undefined); }
          catch { setTimezoneError('Enter a valid timezone, such as Asia/Singapore.'); }
        }} />
    </div>
    <div className={styles.heading}><h2>Modules and classes</h2>
      <span>{modules.length} {modules.length === 1 ? 'module' : 'modules'} · {sessions.length} {sessions.length === 1 ? 'class' : 'classes'} · Weekly</span>
    </div>
    {hasOverlaps(validSessions) && <InlineNotice tone="warning">Some classes overlap.</InlineNotice>}
    <div ref={moduleList} className={styles.moduleList}>
      {modules.map((module, index) => {
        const classes = sessions.filter(item => item.moduleId === module.id);
        const expanded = openId === module.id;
        const label = moduleLabel(module) || `Module ${index + 1}`;
        return <section key={module.id} className={styles.moduleSection} aria-label={label}>
          <div className={styles.moduleHeader}>
            <span className={styles.dot} style={{ background: `var(--${module.colour})` }} />
            <h3><Button variant="text" width="100%" textAlign="left"
              aria-expanded={expanded} aria-controls={`module-${module.id}`} onPress={() => toggleModule(module.id)}
              icon={<Icon icon={expanded ? ChevronUp : ChevronDown} />} iconPosition="right">
              {label} · {classes.length} {classes.length === 1 ? 'class' : 'classes'}
            </Button></h3>
            <Button variant="text" iconOnly icon={<Icon icon={X} />} aria-label={`Remove ${label}`} onPress={() => removeModule(module.id)} />
          </div>
          {!expanded && classes.length > 0 && <ul className={styles.summary}>
            {classes.map(item => <li key={item.id}>{dayLabel(item.day)} · {timeLabel(item.start)}–{timeLabel(item.end)}
              {[item.type, item.group, item.location].filter(Boolean).map((detail, index) => <span key={index}> · {detail}</span>)}
            </li>)}
          </ul>}
          {expanded && <form id={`module-${module.id}`} className={styles.moduleBody} onSubmit={event => finishModule(event, module.id)}>
            {error?.moduleId === module.id && <InlineNotice tone="error" announcement="assertive">{error.message}</InlineNotice>}
            <div className={styles.columns}>
              <div className={styles.details}>
                {usesCodes && <TextField label="Module Code" value={module.code} onChange={code => updateModule(module.id, { code })} />}
                <TextField label="Module Title" isRequired={!usesCodes} value={module.title} onChange={title => updateModule(module.id, { title })} />
                {assigned.includes(module.id) && <fieldset className={styles.colourField}><legend>Module Colour</legend>
                  <div className={styles.colours}>{moduleColours.map(colour => <Button key={colour.id} variant="icon" type="button"
                    color={`var(--${colour.id})`} aria-label={`${colour.label} module colour`} aria-pressed={module.colour === colour.id}
                    onPress={() => updateModule(module.id, { colour: colour.id })}>
                    {module.colour === colour.id && <Icon icon={Check} />}
                  </Button>)}</div>
                </fieldset>}
              </div>
              <div className={styles.classList}>
                <h4>Classes</h4>
                {classes.map((session, classIndex) => <ManualClassFields key={session.id} value={session} index={classIndex}
                  onChange={change => { setSessions(items => items.map(item => item.id === session.id ? { ...item, ...change } : item)); setError(null); }}
                  onRemove={() => { setSessions(items => items.filter(item => item.id !== session.id)); setError(null); }} />)}
                <div><Button type="button" variant="tonal" icon={<Icon icon={Plus} />} onPress={() => addClass(module.id)}>Add class</Button></div>
              </div>
            </div>
            <div className={styles.formActions}><Button type="submit" icon={<Icon icon={Check} />}>Done</Button></div>
          </form>}
        </section>;
      })}
    </div>
    <div><Button variant="tonal" icon={<Icon icon={Plus} />} onPress={addModule}>Add another module</Button></div>
    <p className={styles.localNote}>Draft only · Not saved</p>
  </div>;
}
