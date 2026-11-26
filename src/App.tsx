import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from './components/Button/Button';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));

export default function App() {
  const [addingTask, setAddingTask] = useState(() => location.hash === '#/add-task');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousPage = useRef(addingTask);

  useEffect(() => {
    const changePage = () => setAddingTask(location.hash === '#/add-task');
    window.addEventListener('hashchange', changePage);
    return () => window.removeEventListener('hashchange', changePage);
  }, []);

  useEffect(() => {
    if (previousPage.current !== addingTask) heading.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask]);

  return (
    <>
      <main className={styles.page}>
        <header className={styles.header}>
          {addingTask && <Button variant="text" color="var(--secondary)"
            onPress={() => { location.hash = '/'; }} className={styles.cancel}>Cancel</Button>}
          <h1 ref={heading} tabIndex={-1}>{addingTask ? 'Add task' : 'Home'}</h1>
        </header>
        {addingTask && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage formId={taskFormId} />
        </Suspense>}
      </main>
      <BottomNavigation onAddTask={() => { location.hash = '/add-task'; }}
        taskFormId={addingTask ? taskFormId : undefined} />
    </>
  );
}
