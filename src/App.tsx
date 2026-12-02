import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import { InlineNotice } from './components/InlineNotice/InlineNotice';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const desktopQuery = '(min-width: 768px)';
const addTaskHash = '#/add-task';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));
const ComponentPreview = lazy(() => import('./features/home/components/ComponentPreview').then(module => ({ default: module.ComponentPreview })));

export default function App() {
  const [addingTask, setAddingTask] = useState(() => location.hash === addTaskHash);
  const [desktop, setDesktop] = useState(() => window.matchMedia(desktopQuery).matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const addTaskButton = useRef<HTMLButtonElement>(null);
  const previousPage = useRef(addingTask);
  const [saved, setSaved] = useState(false);
  // The desktop dialog stays mounted while it exits. A new session key gives each opening a fresh form.
  const [taskMounted, setTaskMounted] = useState(addingTask);
  const [taskSession, setTaskSession] = useState(0);
  const latestSession = useRef(0);

  useEffect(() => {
    const media = window.matchMedia(desktopQuery);
    const update = () => setDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const changePage = () => {
      const opening = location.hash === addTaskHash;
      const animatesExit = window.matchMedia(desktopQuery).matches;
      setAddingTask(opening);
      setTaskMounted(mounted => opening || (mounted && animatesExit));
      if (opening) {
        latestSession.current += 1;
        setTaskSession(latestSession.current);
        setSaved(false);
      }
    };
    window.addEventListener('hashchange', changePage);
    return () => window.removeEventListener('hashchange', changePage);
  }, []);

  useEffect(() => {
    if (!desktop && previousPage.current !== addingTask) (heading.current ?? page.current)?.focus();
    if (desktop && previousPage.current && !addingTask) addTaskButton.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask, desktop]);

  // Replacing the entry keeps Back from reopening a closed form.
  const closeTask = () => { location.replace('#/'); };
  const openTask = () => { location.hash = addTaskHash; };
  const taskSaved = () => {
    setSaved(true);
    // A save that finishes after its form was cancelled must not close a newer form.
    if (latestSession.current === taskSession) closeTask();
  };

  return (
    <div className={styles.shell}>
      {desktop && <SidebarNavigation addTaskRef={addTaskButton} onAddTask={openTask} onHome={closeTask} />}
      <main ref={page} tabIndex={-1} aria-label={addingTask && !desktop ? undefined : 'Home'} className={styles.page}>
        {addingTask && !desktop && <header className={styles.header}>
          <h1 ref={heading} tabIndex={-1}>Add task</h1>
        </header>}
        {/* The live region stays mounted so screen readers announce the confirmation when it appears. */}
        <div role="status" aria-live="polite" className={styles.status}>
          {saved && !addingTask && <InlineNotice tone="success">Task saved on this device.</InlineNotice>}
        </div>
        {(!addingTask || desktop) && <Suspense fallback={<p role="status">Loading components…</p>}>
          <ComponentPreview />
        </Suspense>}
        {(addingTask || (taskMounted && desktop)) && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage key={taskSession} formId={taskFormId} desktop={desktop} isOpen={addingTask}
            onClose={closeTask} onExited={() => setTaskMounted(false)} onSaved={taskSaved} />
        </Suspense>}
      </main>
      {!desktop && <BottomNavigation onAddTask={openTask}
        onCancelTask={addingTask ? closeTask : undefined} />}
    </div>
  );
}
