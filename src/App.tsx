import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import { InlineNotice } from './components/InlineNotice/InlineNotice';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));
const ComponentPreview = lazy(() => import('./features/home/components/ComponentPreview').then(module => ({ default: module.ComponentPreview })));

export default function App() {
  const [addingTask, setAddingTask] = useState(() => location.hash === '#/add-task');
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const addTaskButton = useRef<HTMLButtonElement>(null);
  const previousPage = useRef(addingTask);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => setDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const changePage = () => setAddingTask(location.hash === '#/add-task');
    window.addEventListener('hashchange', changePage);
    return () => window.removeEventListener('hashchange', changePage);
  }, []);

  useEffect(() => {
    if (!desktop && previousPage.current !== addingTask) (heading.current ?? page.current)?.focus();
    if (desktop && previousPage.current && !addingTask) addTaskButton.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask, desktop]);

  const closeTask = () => { location.hash = '/'; };
  const openTask = () => { setSaved(false); location.hash = '/add-task'; };
  const taskSaved = () => { setSaved(true); closeTask(); };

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
        {addingTask && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage formId={taskFormId} desktop={desktop} onClose={closeTask} onSaved={taskSaved} />
        </Suspense>}
      </main>
      {!desktop && <BottomNavigation onAddTask={openTask}
        onCancelTask={addingTask ? closeTask : undefined} />}
    </div>
  );
}
