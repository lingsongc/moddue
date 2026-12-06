// App shell: path-based pages, opening and closing Add task, save confirmation notices and starting automatic sync.
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import { pages, type PageId } from './layout/pages';
import { InlineNotice } from './components/InlineNotice/InlineNotice';
import type { TaskRecord } from './features/tasks/domain/task';
import styles from './App.module.css';

const taskFormId = 'add-task-form';
const desktopQuery = '(min-width: 768px)';
const addTaskPath = '/add-task';
const AddTaskPage = lazy(() => import('./features/tasks/pages/AddTaskPage').then(module => ({ default: module.AddTaskPage })));
const ComponentPreview = lazy(() => import('./features/home/components/ComponentPreview').then(module => ({ default: module.ComponentPreview })));
const SyncStatusIndicator = lazy(() => import('./features/account/components/SyncStatusIndicator').then(module => ({ default: module.SyncStatusIndicator })));
const HandbookSetupPage = lazy(() => import('./features/handbooks/pages/HandbookSetupPage').then(module => ({ default: module.HandbookSetupPage })));
const ManualTimetablePage = lazy(() => import('./features/timetable/pages/ManualTimetablePage').then(module => ({ default: module.ManualTimetablePage })));
const MorePage = lazy(() => import('./features/account/pages/MorePage').then(module => ({ default: module.MorePage })));
const AccountPage = lazy(() => import('./features/account/pages/AccountPage').then(module => ({ default: module.AccountPage })));

function readPage(): PageId | null {
  return pages.find(({ id }) => location.pathname === pathFor(id))?.id ?? null;
}

const pathFor = (page: PageId) => (page === 'home' ? '/' : `/${page}`);

// The browser fires popstate only for Back and Forward, so in-app moves announce themselves the same way.
// Moving to the current address does nothing, as hash links did.
function go(path: string, replace = false, state: unknown = null) {
  if (location.pathname === path) return;
  if (replace) history.replaceState(state, '', path);
  else history.pushState(state, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}

export default function App() {
  // While Add task is open, this stays on the page that opened it.
  const [currentPage, setCurrentPage] = useState<PageId>(() => readPage() ?? 'home');
  const [addingTask, setAddingTask] = useState(() => location.pathname === addTaskPath);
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
  const closingTask = useRef(false);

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

  const showTask = (opening: boolean) => {
    setAddingTask(opening);
    setTaskMounted(mounted => opening || (mounted && window.matchMedia(desktopQuery).matches));
    if (opening) {
      latestSession.current += 1;
      setTaskSession(latestSession.current);
      setSaved(false);
    }
  };

  useEffect(() => {
    const changePage = () => {
      closingTask.current = false;
      const opening = location.pathname === addTaskPath;
      const nextPage = readPage();
      if (!opening && !nextPage) {
        go('/', true);
        return;
      }
      showTask(opening);
      if (nextPage) setCurrentPage(nextPage);
    };
    // Only the mobile Add task page has an address; on desktop it opens as a dialog over Home.
    const desktopTask = location.pathname === addTaskPath && window.matchMedia(desktopQuery).matches;
    if (desktopTask || (location.pathname !== addTaskPath && !readPage())) history.replaceState(null, '', '/');
    window.addEventListener('popstate', changePage);
    return () => window.removeEventListener('popstate', changePage);
  }, []);

  useEffect(() => {
    if (!desktop && previousPage.current !== addingTask) (heading.current ?? page.current)?.focus();
    if (desktop && previousPage.current && !addingTask) addTaskButton.current?.focus();
    previousPage.current = addingTask;
  }, [addingTask, desktop]);

  // The desktop dialog has no address. Closing the mobile page steps back over its own entry, so Back
  // neither repeats the page nor reopens the form; a page opened straight from its address is replaced instead.
  const closeTask = () => {
    if (location.pathname !== addTaskPath) {
      showTask(false);
      return;
    }
    // A save that finishes after the user left the form must not navigate.
    if (closingTask.current) return;
    if (history.state?.openedInApp) {
      closingTask.current = true;
      history.back();
    } else go(pathFor(currentPage), true);
  };
  const openTask = () => {
    if (desktop) showTask(true);
    else go(addTaskPath, false, { openedInApp: true });
  };
  const navigate = (page: PageId) => {
    if (page !== currentPage) setSaved(false);
    const onTaskPage = location.pathname === addTaskPath;
    if (addingTask && !onTaskPage) showTask(false);
    // Full-screen pages remember they were opened in the app, so Cancel can step back to where the user was.
    go(pathFor(page), onTaskPage, pages.find(({ id }) => id === page)!.fullScreen ? { openedInApp: true } : null);
  };
  const leaveFullScreen = () => {
    if (history.state?.openedInApp) history.back();
    else go('/', true);
  };
  const taskSaved = (task: TaskRecord) => {
    setSaved(true);
    setRecoveryFailed(false);
    setConfirmations(ids => [...new Set([...ids, `create:${task.id}`])]);
    // A save that finishes after its form was cancelled must not close a newer form.
    if (latestSession.current === taskSession) closeTask();
  };

  const addTaskPage = addingTask && !desktop;
  const { title: pageTitle, fullScreen, desktopPage, mobilePage } = pages.find(({ id }) => id === currentPage)!;
  const title = addTaskPage ? 'Add task' : currentPage === 'home' ? null : pageTitle;
  // A page that belongs to one layout is swapped for its counterpart before the other layout paints it.
  const counterpart = desktop ? desktopPage : mobilePage;
  useLayoutEffect(() => {
    if (counterpart) go(pathFor(counterpart), true);
  }, [counterpart]);

  if (fullScreen && !addingTask) return (
    <main className={styles.fullScreen}>
      <Suspense fallback={<p role="status">Loading Handbook setup…</p>}>
        <HandbookSetupPage onCancel={leaveFullScreen} onEnterTimetableManually={() => go(pathFor('manual-timetable'), true)} />
      </Suspense>
    </main>
  );

  return (
    <div className={styles.shell}>
      {desktop && <SidebarNavigation addTaskRef={addTaskButton} currentPage={currentPage}
        onAddTask={openTask} onNavigate={navigate}
        renderStatus={({ compressed, className, tooltipClassName }) => <Suspense fallback={null}>
          <SyncStatusIndicator compact={compressed} className={className} tooltipClassName={tooltipClassName} onPress={() => navigate('account')} />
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
        {currentPage === 'manual-timetable' && !addTaskPage && <Suspense fallback={<p role="status">Loading manual timetable…</p>}>
          <ManualTimetablePage />
        </Suspense>}
        {currentPage === 'components' && !addTaskPage && <Suspense fallback={<p role="status">Loading components…</p>}>
          <ComponentPreview />
        </Suspense>}
        {currentPage === 'more' && !addTaskPage && <Suspense fallback={<p role="status">Loading…</p>}>
          <MorePage onOpenHandbook={() => navigate('handbook-setup')} onOpenManualTimetable={() => navigate('manual-timetable')} />
        </Suspense>}
        {currentPage === 'account' && !addTaskPage && <Suspense fallback={<p role="status">Loading…</p>}>
          <AccountPage />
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
