import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));

export default function App() {
  const [addingTask, setAddingTask] = useState(() => location.hash === '#/add-task');
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const addTaskButton = useRef<HTMLButtonElement>(null);
  const previousPage = useRef(addingTask);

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
    if (!desktop && previousPage.current !== addingTask) heading.current?.focus();
    if (desktop && previousPage.current && !addingTask) addTaskButton.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask, desktop]);

  const closeTask = () => { location.hash = '/'; };

  return (
    <div className={styles.shell}>
      {desktop && <SidebarNavigation addTaskRef={addTaskButton} onAddTask={() => { location.hash = '/add-task'; }} onHome={closeTask} />}
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 ref={heading} tabIndex={-1}>{addingTask && !desktop ? 'Add task' : 'Home'}</h1>
        </header>
        {addingTask && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage formId={taskFormId} desktop={desktop} onClose={closeTask} />
        </Suspense>}
      </main>
      {!desktop && <BottomNavigation onAddTask={() => { location.hash = '/add-task'; }}
        onCancelTask={addingTask ? closeTask : undefined} />}
    </div>
  );
}
