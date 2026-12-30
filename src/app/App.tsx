// App view shell: the bottom bar, or the navigation rail in the wide layout, path-based pages, the Add task page and
// full-screen Handbook setup, which opens on its own as first setup, after the welcome page, when the device has no Handbook.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarDate } from '@internationalized/date';
import type { CalendarPlace } from '../shared/features/calendar/calendarLayout';
import { BottomNavigation } from './layout/BottomNavigation/BottomNavigation';
import { NavigationRail } from './layout/NavigationRail/NavigationRail';
import { useAppLayout } from './layout/useAppLayout';
import { pages, type PageId } from './pages';
import { useFileView } from '../shared/shell/fileView';
import { go, leaveHandbookEdit, pathFor, readFileRoute, readNotesRoute, requestedHandbookId, requestedModuleId } from '../shared/shell/navigation';
import { notesDestination, rememberNotesPath } from '../shared/shell/notesReturn';
import { useKeepFocusAcrossLayouts } from '../shared/shell/useKeepFocusAcrossLayouts';
import { useAutoSync } from '../shared/features/account/useAutoSync';
import { useFirstSetup } from '../shared/features/handbooks/firstSetup';
import { useTaskSaveNotices } from '../shared/features/entries/useTaskSaveNotices';
import type { EntryKind, SavedEntry } from '../shared/features/entries/taskActions';
import type { TaskEditorState } from '../shared/features/entries/components/TaskEditor';
import { EditTimetableButton } from '../shared/features/timetable/components/EditTimetableButton';
import { TimetableSetupWarning } from '../shared/features/timetable/components/TimetableSetupWarning';
import { useTimetableUploadTitle } from '../shared/features/timetable/useTimetableUploadTitle';
import { hostedSiteUrl } from './hostedSite';
import styles from './App.module.css';
import { useAcademicTerminology } from '../shared/features/handbooks/academicTerminology';

const addTaskPath = '/add-task';
const pagesWithTaskEditing = new Set<PageId>(['tasks', 'calendar', 'module', 'general']);
// Where and how this view reads a timetable image.
const timetableUpload = { serviceUrl: hostedSiteUrl, presentation: 'sheet', canDrop: false } as const;

const AddTaskPage = lazy(() => import('./features/tasks/AddTaskPage').then(module => ({ default: module.AddTaskPage })));
const TasksPage = lazy(() => import('./features/tasks/TasksPage').then(module => ({ default: module.TasksPage })));
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage').then(module => ({ default: module.CalendarPage })));
const SyncStatusIndicator = lazy(() => import('../shared/features/account/components/SyncStatusIndicator').then(module => ({ default: module.SyncStatusIndicator })));
const WelcomePage = lazy(() => import('../shared/features/handbooks/components/welcome/WelcomePage').then(module => ({ default: module.WelcomePage })));
const HandbookSetupPage = lazy(() => import('./features/handbooks/HandbookSetupPage').then(module => ({ default: module.HandbookSetupPage })));
const HandbookEditForm = lazy(() => import('../shared/features/handbooks/components/HandbookEditForm').then(module => ({ default: module.HandbookEditForm })));
const HandbooksView = lazy(() => import('../shared/features/handbooks/components/HandbooksView').then(module => ({ default: module.HandbooksView })));
const TimetableView = lazy(() => import('../shared/features/timetable/components/TimetableView').then(module => ({ default: module.TimetableView })));
const TimetableUploadPage = lazy(() => import('../shared/features/timetable/components/TimetableUploadPage').then(module => ({ default: module.TimetableUploadPage })));
const ManualTimetableEditor = lazy(() => import('../shared/features/timetable/components/ManualTimetableEditor').then(module => ({ default: module.ManualTimetableEditor })));
const ModulesView = lazy(() => import('../shared/features/modules/components/ModulesView').then(module => ({ default: module.ModulesView })));
const NotesPages = lazy(() => import('../shared/features/files/components/NotesPages').then(module => ({ default: module.NotesPages })));
const NotePage = lazy(() => import('../shared/features/notes/components/NotePage').then(module => ({ default: module.NotePage })));
const PdfViewer = lazy(() => import('../shared/features/pdf/components/PdfViewer').then(module => ({ default: module.PdfViewer })));
const GeneralView = lazy(() => import('../shared/features/modules/components/GeneralView').then(module => ({ default: module.GeneralView })));
const ModuleView = lazy(() => import('../shared/features/modules/components/ModuleView').then(module => ({ default: module.ModuleView })));
const MorePage = lazy(() => import('./features/account/MorePage').then(module => ({ default: module.MorePage })));

export default function App() {
  const academicText = useAcademicTerminology();
  const uploadTitle = useTimetableUploadTitle();
  // While Add task is open, this stays on the page that opened it.
  const [currentPage, setCurrentPage] = useState<PageId>(() => readPage() ?? (readFileRoute(location.pathname) === null ? 'home' : 'notes'));
  // Which folder or note is open, from the address, since history state can't open one folder from another.
  const [notesRoute, setNotesRoute] = useState(() => readNotesRoute(location.pathname));
  const [addingTask, setAddingTask] = useState(() => location.pathname === addTaskPath);
  const [addedKind, setAddedKind] = useState<EntryKind>('task');
  const [taskEditor, setTaskEditor] = useState<TaskEditorState | null>(null);
  const editingTask = !addingTask && pagesWithTaskEditing.has(currentPage) && taskEditor !== null;
  const [taskSession, setTaskSession] = useState(0);
  const latestSession = useRef(0);
  const closingTask = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const wasAddingTask = useRef(addingTask);
  const shownPage = useRef(currentPage);
  const wasEditingTask = useRef(editingTask);
  // Where the calendar was left, so it reopens there after adding from it.
  const calendarPlace = useRef<CalendarPlace | undefined>(undefined);
  const keepCalendarPlace = useCallback((place: CalendarPlace) => { calendarPlace.current = place; }, []);
  const fileView = useFileView();
  const notices = useTaskSaveNotices();
  const layout = useAppLayout();
  const shell = useKeepFocusAcrossLayouts(layout, () => document.querySelector<HTMLElement>('nav[aria-label="Main navigation"] button'));
  useAutoSync();
  const firstSetup = useFirstSetup();

  const showTask = (opening: boolean) => {
    setAddingTask(opening);
    if (opening) {
      latestSession.current += 1;
      setTaskSession(latestSession.current);
      setAddedKind('task');
    }
  };

  useEffect(() => {
    const changePage = () => {
      if (fileView.changed()) return;
      closingTask.current = false;
      const opening = location.pathname === addTaskPath;
      const nextPage = readPage();
      if (!opening && !nextPage) { go('/', true); return; }
      showTask(opening);
      if (nextPage && nextPage !== 'calendar') calendarPlace.current = undefined;
      if (nextPage) {
        rememberNotesPath(location.pathname);
        setCurrentPage(nextPage);
        setNotesRoute(readNotesRoute(location.pathname));
      }
    };
    if (location.pathname !== addTaskPath && !readPage() && readFileRoute(location.pathname) === null) history.replaceState(null, '', '/');
    fileView.changed();
    rememberNotesPath(location.pathname);
    window.addEventListener('popstate', changePage);
    return () => window.removeEventListener('popstate', changePage);
  }, [fileView.changed]);

  // Opening or closing Add task, or a new page, moves focus to the page heading, so screen readers announce it.
  useEffect(() => {
    if (wasAddingTask.current === addingTask && shownPage.current === currentPage && wasEditingTask.current === editingTask) return;
    const returningFromEdit = wasEditingTask.current && !editingTask && shownPage.current === currentPage && !addingTask;
    wasAddingTask.current = addingTask;
    shownPage.current = currentPage;
    wasEditingTask.current = editingTask;
    if (!returningFromEdit) (heading.current ?? page.current)?.focus();
  }, [addingTask, currentPage, editingTask]);

  // Closing the Add task page steps back over its own entry, so Back neither repeats the page nor reopens
  // the form; a page opened straight from its address is replaced instead.
  const closeTask = () => {
    // A save that finishes after the user left the form must not navigate.
    if (closingTask.current) return;
    if (history.state?.openedInApp) {
      closingTask.current = true;
      history.back();
    } else go(pathFor(currentPage), true);
  };
  const openTask = () => go(addTaskPath, false, { openedInApp: true });
  const openTaskOn = (date: CalendarDate) => go(addTaskPath, false, { openedInApp: true, date: date.toString() });
  const openTaskIn = (moduleId: string) => go(addTaskPath, false, { openedInApp: true, moduleId });
  const entrySaved = (entry: SavedEntry) => {
    notices.entrySaved(entry);
    // A save that finishes after its form was cancelled must not close a newer form.
    if (latestSession.current === taskSession) closeTask();
  };
  const navigate = (page: PageId, state?: object) => {
    // Full-screen pages remember they were opened in the app, so Cancel can step back to where the user was.
    const fullScreen = pages.find(({ id }) => id === page)!.fullScreen;
    go(page === 'notes' ? notesDestination(location.pathname) : pathFor(page), location.pathname === addTaskPath, fullScreen ? { openedInApp: true } : state ?? null);
  };
  const leaveFullScreen = () => {
    if (history.state?.openedInApp) history.back();
    else go('/', true);
  };

  const { title: pageTitle, fullScreen, width, ownHeading } = pages.find(({ id }) => id === currentPage)!;
  const title = addingTask ? `Add ${addedKind}` : editingTask ? `Edit ${taskEditor.kind}` : ownHeading ? null : currentPage === 'timetable-setup' ? uploadTitle : academicText(pageTitle);
  const showsSyncStatus = layout === 'app' && currentPage === 'home' && !addingTask;
  const cancelTask = addingTask ? closeTask : editingTask ? taskEditor.cancel : undefined;

  // Nothing shows until the device's Handbooks are counted, so first setup never flashes the app first.
  if (firstSetup.stage === 'checking') return null;
  if (firstSetup.stage === 'welcome') return <Suspense fallback={null}><WelcomePage {...firstSetup.welcome} /></Suspense>;
  if ((fullScreen && !addingTask) || firstSetup.stage === 'setup') return (
    <main ref={shell} className={styles.fullScreen} data-layout={layout}>
      <Suspense fallback={<p role="status">Loading Handbook setup…</p>}>
        <HandbookSetupPage layout={layout} onCancel={firstSetup.stage === 'setup' ? undefined : leaveFullScreen} {...firstSetup.setupExits} />
      </Suspense>
    </main>
  );

  return (
    <div ref={shell} className={styles.shell} data-layout={layout}>
      {layout === 'wide-app' && <NavigationRail currentPage={addingTask || editingTask ? null : navigationPage(currentPage)} onNavigate={navigate} onAddTask={openTask}
        onCancelTask={cancelTask} syncStatus={<Suspense fallback={null}><SyncStatusIndicator /></Suspense>} />}
      <main ref={page} tabIndex={-1} aria-label={title ? undefined : academicText(pageTitle)} className={styles.page}
        data-calendar={!addingTask && !editingTask && currentPage === 'calendar' || undefined}
        data-width={addingTask || editingTask ? 'form' : width}>
        {(title || showsSyncStatus) && <header className={styles.header}>
          {title && <h1 ref={heading} tabIndex={-1}>{title}</h1>}
          <span className={styles.headerStatus}>
            {!addingTask && currentPage === 'timetable' && <EditTimetableButton onPress={() => navigate('timetable-setup')} />}
            {showsSyncStatus && <Suspense fallback={null}>
              <SyncStatusIndicator className={styles.syncStatus} />
            </Suspense>}
          </span>
        </header>}
        {!addingTask && currentPage !== 'manual-timetable' && currentPage !== 'timetable-setup' && <TimetableSetupWarning className={styles.setupWarning} onCompleteSetup={() => navigate('timetable-setup')} />}
        {!addingTask && currentPage === 'timetable' && <Suspense fallback={<p role="status">Loading timetable…</p>}>
          <TimetableView detailsAs="sheet" onCreateHandbook={() => navigate('handbook-setup')} onEditingChange={setTaskEditor}
            onEnterTimetable={moduleId => navigate('manual-timetable', moduleId ? { moduleId } : undefined)} />
        </Suspense>}
        {!addingTask && currentPage === 'timetable-setup' && <Suspense fallback={<p role="status">Loading…</p>}>
          <TimetableUploadPage upload={timetableUpload} onDone={() => navigate('timetable')} onEnterManually={() => navigate('manual-timetable')} onCreateHandbook={() => navigate('handbook-setup')} />
        </Suspense>}
        {!addingTask && currentPage === 'manual-timetable' && <Suspense fallback={<p role="status">Loading manual timetable…</p>}>
          <ManualTimetableEditor onCreateHandbook={() => navigate('handbook-setup')} onUploadOrImport={() => navigate('timetable-setup')} openModuleId={requestedModuleId()} />
        </Suspense>}
        {!addingTask && currentPage === 'handbook-edit' && <Suspense fallback={<p role="status">Loading Handbook…</p>}>
          <HandbookEditForm handbookId={requestedHandbookId()} onDone={leaveHandbookEdit} />
        </Suspense>}
        {!addingTask && currentPage === 'handbooks' && <Suspense fallback={<p role="status">Loading Handbooks…</p>}>
          <HandbooksView detailsAs="sheet" onNewHandbook={() => navigate('handbook-setup')} onEdit={handbookId => navigate('handbook-edit', { handbookId })} />
        </Suspense>}
        {!addingTask && currentPage === 'modules' && <Suspense fallback={<p role="status">{academicText('Loading modules…')}</p>}>
          <ModulesView onCreateHandbook={() => navigate('handbook-setup')} onOpenModule={moduleId => navigate('module', { moduleId })} onOpenGeneral={() => navigate('general')} />
        </Suspense>}
        {!addingTask && currentPage === 'module' && <Suspense fallback={<p role="status">{academicText('Loading module…')}</p>}>
          <ModuleView className={styles.ownHeading} moduleId={requestedModuleId()} presentation="sheet" onAddEntry={openTaskIn} onEditingChange={setTaskEditor} onOpenModules={() => navigate('modules')}
            onEditClasses={moduleId => navigate('manual-timetable', { moduleId })} />
        </Suspense>}
        {!addingTask && (currentPage === 'notes' || notesRoute?.page === 'notes-folder') && <Suspense fallback={<p role="status">Loading notes…</p>}>
          <NotesPages folder={notesRoute?.page === 'notes-folder' ? { moduleId: notesRoute.notesModuleId, folderId: notesRoute.notesFolderId } : null} folderClassName={styles.ownHeading}
            presentation="sheet" onOpenNotes={() => navigate('notes')} />
        </Suspense>}
        {!addingTask && notesRoute?.page === 'note' && <Suspense fallback={<p role="status">Loading note…</p>}>
          <NotePage key={notesRoute.noteId} className={styles.ownHeading} noteId={notesRoute.noteId} presentation="sheet" />
        </Suspense>}
        {!addingTask && currentPage === 'general' && <Suspense fallback={<p role="status">Loading General…</p>}>
          <GeneralView className={styles.ownHeading} presentation="sheet" onAdd={openTask} onEditingChange={setTaskEditor} />
        </Suspense>}
        {!addingTask && currentPage === 'tasks' && <Suspense fallback={<p role="status">Loading tasks…</p>}><TasksPage onEditingChange={setTaskEditor} /></Suspense>}
        {!addingTask && currentPage === 'calendar' && <Suspense fallback={<p role="status">Loading calendar…</p>}><CalendarPage swipeArea={page} onEntrySaved={notices.entrySaved} onEditingChange={setTaskEditor}
          onAdd={openTaskOn} initialPlace={calendarPlace.current} onPlaceChange={keepCalendarPlace} /></Suspense>}
        {!addingTask && currentPage === 'more' && <Suspense fallback={<p role="status">Loading…</p>}>
          <MorePage onOpenTasks={() => navigate('tasks')} onOpenHandbooks={() => navigate('handbooks')} onOpenTimetable={() => navigate('timetable')} onOpenModules={() => navigate('modules')} />
        </Suspense>}
        {addingTask && <Suspense fallback={<p role="status">Loading task form…</p>}>
          <AddTaskPage key={taskSession} kind={addedKind} onKindChange={setAddedKind} onSaved={entrySaved} />
        </Suspense>}
      </main>
      {layout === 'app' && <BottomNavigation currentPage={addingTask || editingTask ? null : navigationPage(currentPage)} onNavigate={navigate} onAddTask={openTask}
        onCancelTask={cancelTask} />}
      {fileView.fileId !== null && <Suspense fallback={null}>
        <PdfViewer key={fileView.fileId} fileId={fileView.fileId} presentation="sheet" onClose={fileView.close} guardBack={fileView.guard} />
      </Suspense>}
    </div>
  );
}

// A Notes folder and a note keep Notes current in the navigation.
function navigationPage(page: PageId): PageId {
  return page === 'notes-folder' || page === 'note' ? 'notes' : page;
}

function readPage(): PageId | null {
  return readNotesRoute(location.pathname)?.page
    ?? pages.find(({ id }) => id !== 'notes-folder' && id !== 'note' && location.pathname === pathFor(id))?.id ?? null;
}
