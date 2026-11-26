import { useEffect, useRef, useState } from 'react';
import { IconArrowLeft } from '@tabler/icons-react';
import { Button } from './components/Button/Button';
import { Icon } from './components/Icon';
import { AddTaskPage } from './features/tasks/pages/AddTaskPage';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import styles from './App.module.css';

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
          {addingTask && <Button variant="text" icon={<Icon icon={IconArrowLeft} />}
            onPress={() => { location.hash = '/'; }} className={styles.back}>Back</Button>}
          <h1 ref={heading} tabIndex={-1}>{addingTask ? 'Add task' : 'Home'}</h1>
        </header>
        {/* Keep the local draft mounted when returning to Home. */}
        <div hidden={!addingTask}><AddTaskPage /></div>
      </main>
      <BottomNavigation onAddTask={() => { location.hash = '/add-task'; }} />
    </>
  );
}
