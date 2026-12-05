// App shell: hash-based pages, opening and closing Add task, save confirmation notices and starting automatic sync.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import { pages, type PageId } from './layout/pages';
import { InlineNotice } from './components/InlineNotice/InlineNotice';
import type { TaskRecord } from './features/tasks/domain/task';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const desktopQuery = '(min-width: 768px)';
const addTaskHash = '#/add-task';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));
const ComponentPreview = lazy(() => import('./features/home/components/ComponentPreview').then(module => ({ default: module.ComponentPreview })));
const SyncStatusIndicator = lazy(() => import('./features/account/components/SyncStatusIndicator').then(module => ({ default: module.SyncStatusIndicator })));
const MorePage = lazy(() => import('./features/account/pages/MorePage').then(module => ({ default: module.MorePage })));

function readPage(): PageId | null {
  return pages.find(({ id }) => location.hash === `#/${id}`)?.id ?? null;
}

export default function App() {
  // While Add task is open, this stays on the page that opened it.
  const [currentPage, setCurrentPage] = useState<PageId>(() => readPage() ?? 'home');
  const [addingTask, setAddingTask] = useState(() => location.hash === addTaskHash);
  const [desktop, setDesktop] = useState(() => window.matchMedia(desktopQuery).matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const addTaskButton = useRef<HTMLButtonElement>(null);
  const previousPage = useRef(addingTask);
  const [saved, setSaved] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [confirmations, setConfirmations] = useState<readonly string[]>([]);
  // The desktop dialog stays mounted while it exits. A new session key gives each opening a fresh form.
  const [taskMounted, setTaskMounted] = useState(addingTask);
  const [taskSession, setTaskSession] = useState(0);
  const latestSession = useRef(0);

  useEffect(() => {
    let active = true;
    void import('./features/tasks/data-access/taskStore').then(async ({ taskRepository }) => {
      const pending = await taskRepository.unconfirmedSaves();
      if (active && pending.length) {
        setRecovered(true);
        setConfirmations(ids => [...new Set([...ids, ...pending.map(save => save.requestId)])]);
      }
    }).catch(() => { if (active) setRecoveryFailed(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    void import('./features/account/autoSyncStore').then(({ startAutoSync }) => {
      if (active) stop = startAutoSync();
    }).catch(() => {});
    return () => { active = false; stop?.(); };
  }, []);

  useEffect(() => {
    if (addingTask || !confirmations.length) return;
    // Acknowledge only after the save confirmation has rendered. A failed acknowledgement
    // leaves the receipt available on restart and never changes pending upload work.
    void import('./features/tasks/data-access/taskStore').then(async ({ taskRepository }) => {
      await Promise.all(confirmations.map(id => taskRepository.confirmSave(id)));
      setConfirmations(ids => ids.filter(id => !confirmations.includes(id)));
    }).catch(() => {});
  }, [addingTask, confirmations]);

  useEffect(() => {
    const media = window.matchMedia(desktopQuery);
    const update = () => setDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const changePage = () => {
      const opening = location.hash === addTaskHash;
      const nextPage = readPage();
      if (!opening && !nextPage) {
        location.replace('#/home');
        return;
      }
      const animatesExit = window.matchMedia(desktopQuery).matches;
      setAddingTask(opening);
      setTaskMounted(mounted => opening || (mounted && animatesExit));
      if (opening) {
        latestSession.current += 1;
        setTaskSession(latestSession.current);
        setSaved(false);
      }
      if (nextPage) setCurrentPage(nextPage);
    };
    if (location.hash !== addTaskHash && !readPage()) location.replace('#/home');
    window.addEventListener('hashchange', changePage);
    return () => window.removeEventListener('hashchange', changePage);
  }, []);

  useEffect(() => {
    if (!desktop && previousPage.current !== addingTask) (heading.current ?? page.current)?.focus();
    if (desktop && previousPage.current && !addingTask) addTaskButton.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask, desktop]);

  // Replacing the entry keeps Back from reopening a closed form.
  const closeTask = () => {
    // A save that finishes after the user left the form must not navigate.
    if (location.hash === addTaskHash) location.replace(`#/${currentPage}`);
  };
  const openTask = () => { location.hash = addTaskHash; };
  const navigate = (page: PageId) => {
    if (page !== currentPage) setSaved(false);
    if (addingTask) location.replace(`#/${page}`);
    else location.hash = `#/${page}`;
  };
  const taskSaved = (task: TaskRecord) => {
    setSaved(true);
    setRecoveryFailed(false);
    setConfirmations(ids => [...new Set([...ids, `create:${task.id}`])]);
    // A save that finishes after its form was cancelled must not close a newer form.
    if (latestSession.current === taskSession) closeTask();
  };

  const addTaskPage = addingTask && !desktop;
  const pageTitle = pages.find(({ id }) => id === currentPage)!.title;
  const title = addTaskPage ? 'Add task' : currentPage === 'home' ? null : pageTitle;

  return (
    <div className={styles.shell}>
      {desktop && <SidebarNavigation addTaskRef={addTaskButton} currentPage={currentPage}
        onAddTask={openTask} onNavigate={navigate}
        renderStatus={({ compressed, className, tooltipClassName }) => <Suspense fallback={null}>
          <SyncStatusIndicator compact={compressed} className={className} tooltipClassName={tooltipClassName} onPress={() => navigate('more')} />
        </Suspense>} />}
      <main ref={page} tabIndex={-1} aria-label={title ? undefined : pageTitle} className={styles.page}>
        {(title || !desktop) && <header className={styles.header}>
          {title && <h1 ref={heading} tabIndex={-1}>{title}</h1>}
          {!desktop && <span className={styles.headerStatus}><Suspense fallback={null}>
            <SyncStatusIndicator compact iconSize={24} className={styles.statusButton} onPress={() => navigate('more')} />
          </Suspense></span>}
        </header>}
        {/* The live region stays mounted so screen readers announce the confirmation when it appears. */}
        <div role="status" aria-live="polite" className={styles.status}>
          {saved && !addingTask && <InlineNotice tone="success">Task saved on this device.</InlineNotice>}
          {recovered && !saved && !addingTask && <InlineNotice tone="success">Previous task saves were recovered on this device.</InlineNotice>}
          {recoveryFailed && !addingTask && <InlineNotice tone="error">Couldn’t check previous saves on this device. Try reopening the app.</InlineNotice>}
        </div>
        {currentPage === 'home' && !addTaskPage && <Suspense fallback={<p role="status">Loading components…</p>}>
          <ComponentPreview />
        </Suspense>}
        {currentPage === 'more' && !addTaskPage && <Suspense fallback={<p role="status">Loading…</p>}>
          <MorePage />
        </Suspense>}
        {(addingTask || (taskMounted && desktop)) && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage key={taskSession} formId={taskFormId} desktop={desktop} isOpen={addingTask}
            onClose={closeTask} onExited={() => setTaskMounted(false)} onSaved={taskSaved} />
        </Suspense>}
      </main>
      {!desktop && <BottomNavigation currentPage={addingTask ? null : currentPage} onNavigate={navigate} onAddTask={openTask}
        onCancelTask={addingTask ? closeTask : undefined} />}
    </div>
  );
}
