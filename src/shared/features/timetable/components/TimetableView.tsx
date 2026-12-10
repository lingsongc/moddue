// Timetable page content: the open Handbook's saved classes in the weekly grid, refreshed whenever academic records
// change, with prompts to create a Handbook, complete timetable setup or enter classes when there is nothing to show. Pressing a class opens its details.
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { SavedTimetable } from '../../academic/data-access/academicRepository';
import { timetableContent, type TimetableContent } from '../timetableRecords';
import { ClassDetails } from './ClassDetails';
import { TimetableGrid } from './TimetableGrid/TimetableGrid';
import styles from './TimetableView.module.css';

type TimetableViewProps = {
  detailsAs: 'dialog' | 'sheet';
  onCreateHandbook: () => void;
  onEnterTimetable: (moduleId?: string) => void;
};
type Loaded = { status: 'loading' } | { status: 'failed' } | (TimetableContent & { saved?: SavedTimetable });

export function TimetableView({ detailsAs, onCreateHandbook, onEnterTimetable }: TimetableViewProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => academicRepository.loadTimetable().then(
      saved => { if (active) setLoaded({ ...timetableContent(saved), saved: saved ?? undefined }); },
      () => { if (active) setLoaded({ status: 'failed' }); },
    );
    void load();
    const unsubscribe = academicRepository.subscribe(load);
    return () => { active = false; unsubscribe(); };
  }, []);

  if (loaded.status === 'loading') return <p role="status">Loading your timetable…</p>;
  if (loaded.status === 'failed') return <InlineNotice tone="error">Couldn’t open your timetable on this device. Reload to try again.</InlineNotice>;
  if (loaded.status === 'no-handbook') return <div className={styles.prompt}>
    <InlineNotice tone="info">Create a Handbook to set up your timetable.</InlineNotice>
    <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>
  </div>;
  if (loaded.status === 'setup-incomplete') return <div className={styles.prompt}>
    <InlineNotice tone="info">Complete timetable setup to see your timetable here.</InlineNotice>
    <div><Button onPress={() => onEnterTimetable()}>Complete setup</Button></div>
  </div>;
  if (loaded.status === 'empty') return <div className={styles.prompt}>
    <InlineNotice tone="info">No classes yet. Enter your modules and their weekly classes to see them here.</InlineNotice>
    <div><Button onPress={() => onEnterTimetable()}>Enter timetable</Button></div>
  </div>;

  const slot = loaded.saved?.slots.find(item => item.record.id === selectedId);
  const session = loaded.sessions.find(item => item.id === selectedId);
  const module = loaded.modules.find(item => item.id === session?.moduleId);
  const selected = slot && session && module ? { slot, session, module, timezone: slot.record.timezone } : null;
  return <>
    <TimetableGrid modules={loaded.modules} sessions={loaded.sessions} timezone={loaded.saved?.slots[0]?.record.timezone}
      onSelectClass={setSelectedId} />
    <ClassDetails selected={selected} presentation={detailsAs} onClose={() => setSelectedId(null)}
      onEdit={onEnterTimetable} onDelete={item => academicRepository.deleteClass(item)} />
  </>;
}
