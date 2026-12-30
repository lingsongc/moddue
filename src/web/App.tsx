// Web view shell: sidebar navigation, path-based pages, the Add task dialog and full-screen Handbook setup, which opens on
// its own as first setup, after the welcome page, when the device has no Handbook.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { SidebarNavigation } from './layout/SidebarNavigation/SidebarNavigation';
import { useWebLayout } from './layout/useWebLayout';
import { pages, readWebRoute, webPathFor, type PageId, type WebRoute } from './pages';
import { useFileView } from '../shared/shell/fileView';
import { go, pathFor, readFileRoute } from '../shared/shell/navigation';
import { notesDestination, rememberNotesPath } from '../shared/shell/notesReturn';
import { useKeepFocusAcrossLayouts } from '../shared/shell/useKeepFocusAcrossLayouts';
import { useAutoSync } from '../shared/features/account/useAutoSync';
import { useFirstSetup } from '../shared/features/handbooks/firstSetup';
import { useTaskSaveNotices } from '../shared/features/entries/useTaskSaveNotices';
import type { SavedEntry } from '../shared/features/entries/taskActions';
import { EditTimetableButton } from '../shared/features/timetable/components/EditTimetableButton';
import { TimetableSetupWarning } from '../shared/features/timetable/components/TimetableSetupWarning';
import { useTimetableUploadTitle } from '../shared/features/timetable/useTimetableUploadTitle';
import { UpdateNotice } from './features/update/UpdateNotice';
import styles from './App.module.css';
import { useAcademicTerminology } from '../shared/features/handbooks/academicTerminology';

// Where and how this view reads a timetable image.
const timetableUpload = { serviceUrl: '', presentation: 'dialog', canDrop: true } as const;

const TaskFormDialog = lazy(() => import('../shared/features/entries/components/TaskFormDialog').then(module => ({ default: module.TaskFormDialog })));
const TasksPage = lazy(() => import('./features/tasks/TasksPage').then(module => ({ default: module.TasksPage })));
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage').then(module => ({ default: module.CalendarPage })));
const ComponentPreview = lazy(() => import('./features/home/ComponentPreview').then(module => ({ default: module.ComponentPreview })));
const SidebarAccountButton = lazy(() => import('./features/account/SidebarAccountButton').then(module => ({ default: module.SidebarAccountButton })));
const WelcomePage = lazy(() => import('../shared/features/handbooks/components/welcome/WelcomePage').then(module => ({ default: module.WelcomePage })));
const HandbookSetupPage = lazy(() => import('./features/handbooks/HandbookSetupPage').then(module => ({ default: module.HandbookSetupPage })));
const HandbookEditForm = lazy(() => import('../shared/features/handbooks/components/HandbookEditForm').then(module => ({ default: module.HandbookEditForm })));
const HandbooksView = lazy(() => import('../shared/features/handbooks/components/HandbooksView').then(module => ({ default: module.HandbooksView })));
const TimetableView = lazy(() => import('../shared/features/timetable/components/TimetableView').then(module => ({ default: module.TimetableView })));
const TimetableUploadPage = lazy(() => import('../shared/features/timetable/components/TimetableUploadPage').then(module => ({ default: module.TimetableUploadPage })));
const ManualTimetablePage = lazy(() => import('./features/timetable/ManualTimetablePage').then(module => ({ default: module.ManualTimetablePage })));
const ModulesView = lazy(() => import('../shared/features/modules/components/ModulesView').then(module => ({ default: module.ModulesView })));
const NotesPages = lazy(() => import('../shared/features/files/components/NotesPages').then(module => ({ default: module.NotesPages })));
const NotePage = lazy(() => import('../shared/features/notes/components/NotePage').then(module => ({ default: module.NotePage })));
const PdfViewer = lazy(() => import('../shared/features/pdf/components/PdfViewer').then(module => ({ default: module.PdfViewer })));
const GeneralView = lazy(() => import('../shared/features/modules/components/GeneralView').then(module => ({ default: module.GeneralView })));
const ModuleView = lazy(() => import('../shared/features/modules/components/ModuleView').then(module => ({ default: module.ModuleView })));
const AccountPage = lazy(() => import('../shared/features/account/components/AccountPage').then(module => ({ default: module.AccountPage })));

export default function App() {
  const academicText = useAcademicTerminology();
  const uploadTitle = useTimetableUploadTitle();
  const [route, setRoute] = useState<WebRoute>(() => readWebRoute(location.pathname) ?? { page: readFileRoute(location.pathname) === null ? 'home' : 'notes' });
  const currentPage = route.page;
  const [addingTask, setAddingTask] = useState(false);
  // The dialog stays mounted while it exits. A new session key gives each opening a fresh form.
  const [taskMounted, setTaskMounted] = useState(false);
  const [taskSession, setTaskSession] = useState(0);
  const [taskModule, setTaskModule] = useState<string>();
  const latestSession = useRef(0);
  const addTaskButton = useRef<HTMLButtonElement>(null);
  // A module's page has its own Add, so closing the form returns focus to whichever button opened it.
  const taskOpener = useRef<Element | null>(null);
  const wasAddingTask = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const shownPage = useRef(currentPage);
  const fileView = useFileView();
  const notices = useTaskSaveNotices();
  const layout = useWebLayout();
  const shell = useKeepFocusAcrossLayouts(layout, () => addTaskButton.current);
  useAutoSync();
  const firstSetup = useFirstSetup();

  useEffect(() => {
    const changePage = () => {
      if (fileView.changed()) return;
      const nextRoute = readWebRoute(location.pathname);
      if (!nextRoute) { go('/', true); return; }
      setAddingTask(false);
      rememberNotesPath(location.pathname);
      setRoute(nextRoute);
    };
    if (!readWebRoute(location.pathname) && readFileRoute(location.pathname) === null) history.replaceState(null, '', '/');
    fileView.changed();
    rememberNotesPath(location.pathname);
    window.addEventListener('popstate', changePage);
    return () => window.removeEventListener('popstate', changePage);
  }, [fileView.changed]);

  useEffect(() => {
    if (wasAddingTask.current && !addingTask) {
      const opener = taskOpener.current;
      (opener instanceof HTMLElement && opener.isConnected && opener !== document.body ? opener : addTaskButton.current)?.focus();
    }
    wasAddingTask.current = addingTask;
  }, [addingTask]);

  // A new page moves focus to its heading, so screen readers announce it.
  useEffect(() => {
    if (shownPage.current === currentPage) return;
    shownPage.current = currentPage;
    (heading.current ?? page.current)?.focus();
  }, [currentPage]);

  const openTask = (moduleId?: string) => {
    taskOpener.current = document.activeElement;
    setTaskModule(moduleId);
    latestSession.current += 1;
    setTaskSession(latestSession.current);
    setTaskMounted(true);
    setAddingTask(true);
  };
  const closeTask = () => setAddingTask(false);
  const entrySaved = (entry: SavedEntry) => {
    notices.entrySaved(entry);
    // A save that finishes after its form was cancelled must not close a newer form.
    if (latestSession.current === taskSession) closeTask();
  };
  const navigate = (page: PageId, target?: { moduleId?: string; handbookId?: string }) => {
    // Setup and Handbook editing remember in-app entry so Cancel can return to the previous page.
    go(page === 'notes' ? notesDestination(location.pathname) : webPathFor(page, target), false, pages.find(({ id }) => id === page)!.fullScreen || page === 'handbook-edit' ? { openedInApp: true } : null);
  };
  const leaveHandbookEdit = () => {
    if (history.state?.openedInApp) history.back();
    else go(pathFor('handbooks'), true);
  };
  const leaveFullScreen = () => {
    if (history.state?.openedInApp) history.back();
    else go('/', true);
  };

  const { title: pageTitle, fullScreen, width, ownHeading } = pages.find(({ id }) => id === currentPage)!;
  const title = currentPage === 'timetable-setup' ? uploadTitle : academicText(pageTitle);

  // Nothing shows until the device's Handbooks are counted, so first setup never flashes the app first.
  if (firstSetup.stage === 'checking') return null;
  if (firstSetup.stage === 'welcome') return <Suspense fallback={null}><WelcomePage {...firstSetup.welcome} /></Suspense>;
  if (fullScreen || firstSetup.stage === 'setup') return (
    <main ref={shell} className={styles.fullScreen} data-layout={layout}>
      <Suspense fallback={<p role="status">Loading Handbook setup…</p>}>
        <HandbookSetupPage layout={layout} onCancel={firstSetup.stage === 'setup' ? undefined : leaveFullScreen} {...firstSetup.setupExits} />
      </Suspense>
    </main>
  );

  return (
    <div ref={shell} className={styles.shell} data-layout={layout}>
      <SidebarNavigation addTaskRef={addTaskButton} alwaysCompressed={layout === 'narrow-web'} currentPage={sidebarPage(currentPage)} onAddTask={() => openTask()} onNavigate={navigate}
        renderStatus={({ compressed, labelsHidden }) => <Suspense fallback={null}>
          <SidebarAccountButton compressed={compressed} labelsHidden={labelsHidden} current={currentPage === 'account'} onPress={() => navigate('account')} />
        </Suspense>} />
      <main ref={page} tabIndex={-1} className={styles.page} data-calendar={currentPage === 'calendar' || undefined}>
        <div className={styles.column} data-width={width}>
          {!ownHeading && <header className={styles.header}><h1 ref={heading} tabIndex={-1}>{title}</h1>
            {currentPage === 'timetable' && <EditTimetableButton className={styles.headerAction} onPress={() => navigate('timetable-setup')} />}
          </header>}
          <UpdateNotice className={styles.setupWarning} />
          {currentPage !== 'manual-timetable' && currentPage !== 'timetable-setup' && <TimetableSetupWarning className={styles.setupWarning} onCompleteSetup={() => navigate('timetable-setup')} />}
          {currentPage === 'tasks' && <Suspense fallback={<p role="status">Loading tasks…</p>}><TasksPage /></Suspense>}
          {currentPage === 'calendar' && <Suspense fallback={<p role="status">Loading calendar…</p>}><CalendarPage onEntrySaved={notices.entrySaved} /></Suspense>}
          {currentPage === 'timetable' && <Suspense fallback={<p role="status">Loading timetable…</p>}>
            <TimetableView detailsAs="dialog" onCreateHandbook={() => navigate('handbook-setup')}
              onEnterTimetable={moduleId => navigate('manual-timetable', moduleId ? { moduleId } : undefined)} />
          </Suspense>}
          {currentPage === 'timetable-setup' && <Suspense fallback={<p role="status">Loading…</p>}>
            <TimetableUploadPage upload={timetableUpload} onDone={() => navigate('timetable')} onEnterManually={() => navigate('manual-timetable')} onCreateHandbook={() => navigate('handbook-setup')} />
          </Suspense>}
          {currentPage === 'manual-timetable' && <Suspense fallback={<p role="status">Loading manual timetable…</p>}>
            <ManualTimetablePage key={route.moduleId} onCreateHandbook={() => navigate('handbook-setup')} onUploadOrImport={() => navigate('timetable-setup')} openModuleId={route.moduleId} />
          </Suspense>}
          {currentPage === 'handbook-edit' && <Suspense fallback={<p role="status">Loading Handbook…</p>}>
            <HandbookEditForm key={route.handbookId} handbookId={route.handbookId ?? null} onDone={leaveHandbookEdit} />
          </Suspense>}
          {currentPage === 'handbooks' && <Suspense fallback={<p role="status">Loading Handbooks…</p>}>
            <HandbooksView detailsAs="dialog" onNewHandbook={() => navigate('handbook-setup')} onEdit={handbookId => navigate('handbook-edit', { handbookId })} />
          </Suspense>}
          {currentPage === 'modules' && <Suspense fallback={<p role="status">{academicText('Loading modules…')}</p>}>
            <ModulesView onCreateHandbook={() => navigate('handbook-setup')} onOpenModule={moduleId => navigate('module', { moduleId })} onOpenGeneral={() => navigate('general')} />
          </Suspense>}
          {currentPage === 'module' && <Suspense fallback={<p role="status">{academicText('Loading module…')}</p>}>
            <ModuleView key={route.moduleId} className={styles.ownHeading} moduleId={route.moduleId} presentation="dialog" onAddEntry={openTask} onOpenModules={() => navigate('modules')}
              onEditClasses={moduleId => navigate('manual-timetable', { moduleId })} />
          </Suspense>}
          {(currentPage === 'notes' || currentPage === 'notes-folder') && <Suspense fallback={<p role="status">Loading notes…</p>}>
            <NotesPages folder={currentPage === 'notes' ? null : { moduleId: route.notesModuleId, folderId: route.notesFolderId }} folderClassName={styles.ownHeading}
              presentation="dialog" onOpenNotes={() => navigate('notes')} />
          </Suspense>}
          {currentPage === 'note' && route.noteId && <Suspense fallback={<p role="status">Loading note…</p>}>
            <NotePage key={route.noteId} className={styles.ownHeading} noteId={route.noteId} presentation="dialog" />
          </Suspense>}
          {currentPage === 'general' && <Suspense fallback={<p role="status">Loading General…</p>}>
            <GeneralView className={styles.ownHeading} presentation="dialog" onAdd={() => openTask()} />
          </Suspense>}
          {currentPage === 'components' && <Suspense fallback={<p role="status">Loading components…</p>}>
            <ComponentPreview />
          </Suspense>}
          {currentPage === 'account' && <Suspense fallback={<p role="status">Loading…</p>}>
            <AccountPage presentation="dialog" />
          </Suspense>}
        </div>
        {taskMounted && <Suspense fallback={null}>
          <TaskFormDialog key={taskSession} isOpen={addingTask} initialModuleId={taskModule}
            onClose={closeTask} onExited={() => setTaskMounted(false)} onSaved={entrySaved} />
        </Suspense>}
      </main>
      {fileView.fileId !== null && <Suspense fallback={null}>
        <PdfViewer key={fileView.fileId} fileId={fileView.fileId} presentation="dialog" onClose={fileView.close} guardBack={fileView.guard} />
      </Suspense>}
    </div>
  );
}

// Pages without a sidebar destination keep the destination they were opened from current.
function sidebarPage(page: PageId): PageId {
  if (page === 'handbook-edit') return 'handbooks';
  if (page === 'manual-timetable' || page === 'timetable-setup') return 'timetable';
  if (page === 'module' || page === 'general') return 'modules';
  if (page === 'notes-folder' || page === 'note') return 'notes';
  return page;
}
