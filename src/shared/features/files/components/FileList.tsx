// What is in a folder: its subfolders, notes and files in one list, with creation actions, kind filters, and a search that
// also covers the folders inside it and the text of notes. Items are selected, dragged, moved, cut, copied and pasted as in
// a computer's file explorer; while any are selected, a bar replaces the search. The web view also adds files dropped on
// it. A file's row shows whether it is available offline, how many tasks, events and notes link to it and how its upload
// or download stands.
import * as v from 'valibot';
import { startTransition, useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState, useSyncExternalStore, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { DropZone, FileTrigger, isFileDropItem, type DropItem, type Key } from 'react-aria-components';
import { Plus } from '@keyline-icons/react';
import { ActionMenu, ContextMenu, type ActionMenuItem } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NameDialog } from '../../../components/Dialog/NameDialog';
import { SearchBar } from '../../../components/Fields/SearchBar';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { setNotesFileView, setNotesFolderView, useNotesFileView, useNotesFolderView, type NotesDisplayMode } from '../../../shell/devicePreferences';
import { folderPath, go, keepInEntry, keptInEntry, notePath } from '../../../shell/navigation';
import type { Place, Placement } from '../../../sync/placement';
import { ItemRow } from '../../notes/components/ItemRow';
import { MoveToDialog } from '../../notes/components/MoveToDialog';
import { SelectionBar } from '../../notes/components/SelectionBar';
import { folderRepository, noteRepository } from '../../notes/data-access/noteStore';
import { countWithin, filesWithin, folderContents, itemKey, nameOf, placeOfItem, refOf, searchedContents, shownItems, type FolderContents, type ItemFilter, type ItemKind, type ListedItem } from '../../notes/folderContents';
import { itemClipboard } from '../../notes/itemClipboard';
import { holdItems, moveItems, pasteItems, removeItems, type NamedPlace } from '../../notes/itemCommands';
import { groupItemActions, itemMenu, selectionMenu, type ItemAction, type ItemMenuContext } from '../../notes/itemMenus';
import { holdsItems, useItemDragging } from '../../notes/useItemDragging';
import { excerptOf, foldText, hasWords, markName, searchText, searchWords } from '../../notes/noteSearch';
import { locationName, moduleLabel, moduleName, offlineState, placeName, useNotesLibrary, type NotesLibrary } from '../../notes/useNotes';
import { useNoteTexts } from '../../notes/useNoteTexts';
import { attachmentRepository, transferProgress } from '../data-access/attachmentStore';
import type { OfflineTarget } from '../data-access/attachmentRepository';
import { attachmentMimeTypes } from '../domain/attachment';
import { addFilesProblem, stopsAdding } from '../fileListView';
import { DriveCopyStatus, useDriveBusy } from './DriveCopyStatus';
import { FileGrid, FileRow } from './FileRow';
import { ImageThumbnail } from './ImageThumbnail';
import { NotesViewTabs } from './NotesViewTabs';
import { useDriveActions } from './useDriveActions';
import { useFileActions } from './useFileActions';
import styles from './FileList.module.css';

/** words are those searched for; onLeave is called before a folder is opened. */
export type OverviewContext = { library: NotesLibrary | null; words: readonly string[]; onLeave(): void; onAddFiles: ((files: File[], to: Place) => void) | null };
type FileListProps = {
  /** The module shown, or null for General. */
  moduleId: string | null;
  /** The folder inside it, or null for its top level. */
  folderId?: string | null;
  presentation: Presentation;
  /** A heading for the section; a folder page leaves it out because the page title names the folder. */
  title?: string;
  viewChoice?: boolean;
  overview?(mode: NotesDisplayMode, context: OverviewContext): ReactNode;
};
const kindOptions = [{ id: 'note', label: 'Notes' }, { id: 'pdf', label: 'PDFs' }, { id: 'image', label: 'Images' }];
const nothing: FolderContents = { path: [], folders: [], notes: [], files: [] };
const filterEntry = 'notesFilter';
// More than any screen shows at first.
const firstRows = 40;
// More than a tile has room for.
const previewLength = 240;
const filterSchema = v.object({ query: v.string(), kinds: v.array(v.picklist(['note', 'pdf', 'image'])) });
const kindNames = { folder: 'folder', note: 'note', attachment: 'file' } as const;

export function FileList({ moduleId, folderId = null, presentation, title, viewChoice = false, overview }: FileListProps) {
  const { query, retry } = useNotesLibrary();
  const library = query.status === 'loaded' ? query.value : null;
  const place = useMemo<Place>(() => ({ moduleId, folderId }), [moduleId, folderId]);
  const isOverview = overview !== undefined;
  // Drawing hundreds of rows takes a moment, so a first load shows the top ones before the rest. With the data already here
  // every row is drawn at once, so Back finds its scroll position.
  const [drawsAll, setDrawsAll] = useState(library !== null);
  useEffect(() => { if (library) startTransition(() => setDrawsAll(true)); }, [library]);
  const [filter, setFilter] = useState(keptFilter);
  useEffect(() => { if (keptInEntry(filterEntry) !== undefined) keepInEntry(filterEntry, undefined); }, []);
  const words = useMemo(() => searchWords(filter.query), [filter.query]);
  const isSearching = words.length > 0;
  const contents = useMemo(() => library ? folderContents(place, library) : nothing, [library, place]);
  const savedMode = useNotesFileView();
  const overviewMode = useNotesFolderView();
  const chosenMode = overview ? overviewMode : savedMode;
  const mode = isSearching || !viewChoice ? 'list' : chosenMode;
  // Grid tiles show how a note starts.
  const { status: textStatus, texts } = useNoteTexts(isSearching || (mode === 'grid' && contents.notes.length > 0), library);
  // The overview searches everything it leads to: General and the open Handbook's modules.
  const searched = useMemo(() => !library || !isSearching ? contents
    : searchedContents(isOverview ? [{ moduleId: null }, ...library.modules.map(module => ({ moduleId: module.id }))] : [place], library),
  [library, isSearching, contents, isOverview, place]);
  const shown = useMemo(() => shownItems(searched, filter, texts), [searched, filter, texts]);
  const found = useMemo(() => new Map(!library || !isSearching ? [] : shown.map(item => [itemKey(refOf(item)), {
    name: markName(nameOf(item), words),
    location: locationName(placeOfItem(item, library.placement), library, isOverview ? null : place),
    excerpt: item.type === 'note' ? excerptOf(texts.get(item.note.note.id) ?? searchText(''), words) : null,
  }])), [library, isSearching, shown, isOverview, place, texts, words]);
  const byKey = useMemo(() => new Map(shown.map(item => [itemKey(refOf(item)), item])), [shown]);
  const here: NamedPlace = { place, name: library ? placeName(place, library) : '' };
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(new Set());
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState<{ item: ListedItem | null } | null>(null);
  const [moving, setMoving] = useState<ListedItem[] | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: ListedItem[] } | null>(null);
  const held = useSyncExternalStore(itemClipboard.subscribe, itemClipboard.get, itemClipboard.get);
  const actions = useFileActions(presentation);
  const drive = useDriveActions(presentation, { moduleId, folderId, moduleName: id => moduleName(library?.modules ?? [], id),
    foldersOf: file => library?.placement.path(file.attachment) ?? [] });
  const copying = useDriveBusy();
  const { problem, setProblem } = actions;
  // Live upload and download progress isn't stored with the files, so the rows redraw when it moves.
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => transferProgress.subscribe(redraw), []);
  // A second choice made while files are still saving is ignored, so one press never adds a file twice.
  const busy = useRef(false);
  // When the last row leaves, focus returns to the creation control. React Aria handles the other rows.
  const removing = useRef(false);
  const section = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const canDrop = presentation === 'dialog';

  // React doesn't expose the native file picker's cancel event.
  useEffect(() => {
    const input = fileInput.current;
    const focusAdd = () => section.current?.querySelector<HTMLElement>('[aria-label="Add to notes"]')?.focus();
    input?.addEventListener('cancel', focusAdd);
    return () => input?.removeEventListener('cancel', focusAdd);
  }, [viewChoice]);

  const selection = shown.filter(item => chosen.has(itemKey(refOf(item))));
  // Whatever stops being shown leaves the selection for good, so nothing hidden is ever moved or deleted.
  useEffect(() => {
    if ([...chosen].some(key => !byKey.has(String(key)))) setChosen(new Set([...chosen].filter(key => byKey.has(String(key)))));
  }, [byKey, chosen]);

  useEffect(() => {
    if (!removing.current || shown.length > 0) return;
    removing.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    section.current?.querySelector<HTMLElement>(viewChoice ? '[aria-label="Add to notes"]' : '[data-new-note]')?.focus();
  }, [shown, viewChoice]);

  const addTo = async (files: readonly File[], to: Place) => {
    if (busy.current || files.length === 0) return;
    busy.current = true;
    setAdding(true);
    const failures: { name: string; error: unknown }[] = [];
    for (const file of files) {
      try {
        await attachmentRepository.add({ id: crypto.randomUUID(), moduleId: to.moduleId, folderId: to.folderId ?? null, filename: file.name, contents: file });
      } catch (error) {
        failures.push({ name: file.name, error });
        if (stopsAdding(error)) break;
      }
    }
    busy.current = false;
    setAdding(false);
    if (failures.length > 0) showToast({ message: addFilesProblem(failures), tone: 'error' });
  };
  const add = (files: readonly File[]) => addTo(files, place);
  const drop = async (items: DropItem[]) => {
    await add(await Promise.all(items.filter(isFileDropItem).map(item => item.getFile())));
  };
  const newNote = async () => {
    setProblem(null);
    const id = crypto.randomUUID();
    try {
      await noteRepository.create({ id, moduleId, folderId, title: '' });
      go(notePath(id), false, { newNote: true });
    } catch {
      setProblem('Couldn’t create a note. Try again.');
    }
  };

  const offlineOf: ItemMenuContext['offlineOf'] = item => {
    if (item.type === 'attachment') return item.file.availableOffline === 'folder' ? 'above' : item.file.availableOffline && 'own';
    return item.type === 'folder' && library ? offlineState({ moduleId: item.folder.moduleId, folderId: item.folder.id }, library) : null;
  };
  const menuContext: ItemMenuContext = { linked: library?.connected ?? false, copying, offlineOf };
  const remove = async (items: ListedItem[]) => {
    removing.current = true;
    if (!await removeItems(items.map(refOf), items.length === 1 ? nameOf(items[0]) : null)) removing.current = false;
  };
  // Back from what is opened returns to the same search.
  const keepFilter = () => { if (isSearching) keepInEntry(filterEntry, filter); };
  const open = (item: ListedItem) => {
    if (item.type !== 'attachment') keepFilter();
    if (item.type === 'folder') go(folderPath(item.folder.id));
    else if (item.type === 'note') go(notePath(item.note.note.id), false, isSearching ? { fromSearch: filter.query } : null);
    else void actions.open(item.file);
  };
  const act = (action: ItemAction, items: ListedItem[]) => {
    // A search can list both a folder and a file in it.
    const files = [...new Set(items.flatMap(item => item.type === 'attachment' ? [item.file]
      : item.type === 'folder' && library ? filesWithin({ moduleId: item.folder.moduleId, folderId: item.folder.id }, library) : []))];
    const [item] = items;
    if (action === 'open') open(item);
    else if (action === 'download') void actions.saveCopies(files);
    else if (action === 'save-to-drive') drive.saveFiles(files, items.length === 1 && item.type === 'attachment' ? item.file.attachment.filename : null);
    else if (action === 'link') actions.linkTo(files[0]);
    else if (action === 'retry') void actions.retryUpload(files[0]);
    else if (action === 'offline') void actions.setOffline(items.map(offlineTarget), !items.every(offlineOf));
    else if (action === 'move') setMoving(items);
    else if (action === 'cut' || action === 'copy') holdItems(action, items.map(refOf), items.map(nameOf));
    else if (action === 'rename') setNaming({ item });
    else void remove(items);
  };

  // The selected items, or without any the one that has focus.
  const targets = (from: Element | null): ListedItem[] => {
    if (selection.length > 0) return selection;
    const item = itemAt(from, byKey);
    return item ? [item] : [];
  };
  const pressKey = (event: KeyboardEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.target as Node) || event.ctrlKey || event.metaKey || event.altKey) return;
    const items = event.key === 'Delete' || event.key === 'F2' ? targets(event.target as Element) : [];
    if (items.length === 0 || (event.key === 'F2' && items.length > 1)) return;
    event.preventDefault();
    act(event.key === 'F2' ? 'rename' : 'delete', items);
  };
  const paste = async () => { removing.current = await pasteItems(here); };
  // Browsers send these events to the text cursor's place, or to the page when there is none, so what counts is where focus is.
  const heardClipboard = (event: ClipboardEvent) => {
    const focused = document.activeElement ?? document.body;
    if (event.defaultPrevented || isElsewhere(focused)) return;
    const inside = section.current?.contains(focused);
    if (event.type !== 'paste') {
      const items = targets(focused);
      if (!inside || items.length === 0 || !getSelection()?.isCollapsed) return;
      event.preventDefault();
      event.clipboardData?.setData('text/plain', items.map(nameOf).join('\n'));
      itemClipboard.set(event.type as 'cut' | 'copy', items.map(refOf));
      return;
    }
    // A newly opened folder has focus on its heading, or nowhere, so on a folder's own page pasting is heard anywhere. The
    // drop zone's own control, which is beside this section, adds pasted files itself.
    const inDropZone = canDrop && !inside && !focused.contains(section.current) && section.current?.parentElement?.contains(focused);
    if (inDropZone || (!inside && !viewChoice)) return;
    const files = [...event.clipboardData?.files ?? []];
    if (files.length === 0 && !itemClipboard.get()) return;
    event.preventDefault();
    if (files.length > 0) void add(files);
    else void paste();
  };
  const latestClipboard = useRef(heardClipboard);
  latestClipboard.current = heardClipboard;
  useEffect(() => {
    const listener = (event: ClipboardEvent) => latestClipboard.current(event);
    // A cut is cancelled from anywhere on the page, since focus may be on the bar or in a folder opened to paste into.
    const cancelCut = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && itemClipboard.get()?.mode === 'cut' && !isElsewhere(document.activeElement ?? document.body)) itemClipboard.clear();
    };
    document.addEventListener('keydown', cancelCut, true);
    for (const type of ['cut', 'copy', 'paste'] as const) document.addEventListener(type, listener);
    return () => {
      document.removeEventListener('keydown', cancelCut, true);
      for (const type of ['cut', 'copy', 'paste'] as const) document.removeEventListener(type, listener);
    };
  }, []);

  const rightClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    // On touch a long press selects instead.
    if ((event.nativeEvent as PointerEvent).pointerType === 'touch' || !library) return;
    if (!event.currentTarget.contains(target) || target.closest('input, a, [data-module-folders]')) return;
    event.preventDefault();
    const item = itemAt(target, byKey);
    if (item && !selection.includes(item)) setChosen(new Set([itemKey(refOf(item))]));
    setMenu({ x: event.clientX, y: event.clientY, items: !item ? [] : selection.includes(item) ? selection : [item] });
  };
  // On a Notes page the space around the list belongs to the folder too.
  const pressPage = useEffectEvent((event: globalThis.MouseEvent) => {
    const target = event.target as Element;
    if (section.current?.contains(target) || target.closest('header, input, a, button') || !library) return;
    if (event.type === 'click') { if (selection.length > 0) setChosen(new Set()); return; }
    if ((event as PointerEvent).pointerType === 'touch') return;
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, items: [] });
  });
  useEffect(() => {
    const page = viewChoice ? section.current?.closest('main') : null;
    if (!page) return;
    const press = (event: globalThis.MouseEvent) => pressPage(event);
    for (const type of ['click', 'contextmenu'] as const) page.addEventListener(type, press);
    return () => { for (const type of ['click', 'contextmenu'] as const) page.removeEventListener(type, press); };
  }, [viewChoice]);
  // Android starts a drag just before React Aria's long press is up, which would cancel the press before it selects the row.
  const byTouch = useRef(false);
  const holdDrag = (event: DragEvent<HTMLElement>) => {
    if (!byTouch.current || selection.length > 0) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const clickAway = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (selection.length > 0 && event.currentTarget.contains(target) && !target.closest('[data-items] [role="row"], [role="toolbar"], button, input, a')) setChosen(new Set());
  };
  const clearSelection = () => {
    setChosen(new Set());
    section.current?.querySelector<HTMLElement>('[data-items] [role="grid"]')?.focus();
  };

  const onAddFiles = useCallback((files: File[], to: Place) => { void addTo(files, to); }, []);
  const dragAndDropHooks = useItemDragging({
    placement: library?.placement ?? null, here: place, onAddFiles: canDrop ? onAddFiles : null,
    itemOf: key => { const item = byKey.get(String(key)); return item ? { ref: refOf(item), name: nameOf(item) } : null; },
    placeOf: key => { const item = byKey.get(String(key)); return item?.type === 'folder' ? { place: { moduleId: item.folder.moduleId, folderId: item.folder.id }, name: item.folder.name } : null; },
  });

  const folderOffline = library && offlineState(place, library);
  const allFiles = library ? filesWithin(place, library) : [];
  const actOnFolder = (action: string) => {
    if (action === 'new-note') void newNote();
    else if (action === 'add-file') fileInput.current?.click();
    else if (action === 'new-folder') setNaming({ item: null });
    else if (action === 'paste') void paste();
    else if (action === 'add-from-drive') drive.addFromDrive();
    else if (action === 'save-to-drive') drive.saveFiles(allFiles, null);
    else if (action === 'offline') void actions.setOffline([folderId ? { kind: 'note-folder', id: folderId } : { kind: 'folder', moduleId }], !folderOffline);
  };
  const addFromDrive: ActionMenuItem[] = menuContext.linked ? [{ id: 'add-from-drive', label: 'Add from Google Drive', isDisabled: copying }] : [];
  const keepFolder: ActionMenuItem[] = [
    ...menuContext.linked ? [{ id: 'save-to-drive', label: 'Save folder to Google Drive', isDisabled: copying || allFiles.length === 0 }] : [],
    ...folderOffline === 'above' ? [] : [{ id: 'offline', label: folderOffline ? 'Remove offline access' : 'Make available offline' }]];
  const folderActions = viewChoice ? <>
    <ActionMenu triggerLabel="Add to notes" triggerStyle="primary" triggerIcon={<Plus />} isDisabled={!library}
      items={[{ id: 'new-note', label: 'New note' }, { id: 'add-file', label: 'Add file', isDisabled: adding }, ...addFromDrive, { id: 'new-folder', label: 'New folder' },
        ...held ? [{ id: 'paste', label: 'Paste' }] : [],
        // The overview lists more than one folder, so what keeps a whole folder is on the folder's own page.
        ...isOverview ? [] : keepFolder.map((item, index) => ({ ...item, separatorBefore: index === 0 }))]}
      onAction={actOnFolder} />
    <input ref={fileInput} type="file" hidden multiple accept={[...attachmentMimeTypes, '.pdf', '.png', '.jpg', '.jpeg', '.webp'].join(',')}
      onChange={event => {
        void add([...event.currentTarget.files ?? []]);
        event.currentTarget.value = '';
        section.current?.querySelector<HTMLElement>('[aria-label="Add to notes"]')?.focus();
      }} />
  </> : <div className={styles.actions}>
    <Button icon={<Plus />} isDisabled={!library} onPress={() => { void newNote(); }} data-new-note>New note</Button>
    <FileTrigger acceptedFileTypes={[...attachmentMimeTypes, '.pdf', '.png', '.jpg', '.jpeg', '.webp']} allowsMultiple onSelect={list => { void add(list ? [...list] : []); }}>
      <Button variant="tonal" icon={<Plus />} isPending={adding}>Add file</Button>
    </FileTrigger>
    <ActionMenu triggerLabel="Folder actions" triggerStyle="plain" isDisabled={!library}
      items={[{ id: 'new-folder', label: 'New folder' }, { id: 'paste', label: 'Paste', isDisabled: !held }, ...addFromDrive, ...keepFolder]}
      onAction={actOnFolder} />
  </div>;

  const hasModules = isOverview && library !== null && library.modules.some(module => hasWords(foldText(moduleLabel(module)), words));
  const isEmpty = contents.folders.length + contents.notes.length + contents.files.length === 0;
  const kindFilters = <div className={styles.kindFilters} inert={selection.length > 0}>
    <FilterChips label="Kind" selectionMode="multiple" selectedKeys={filter.kinds}
      onSelectionChange={keys => setFilter(current => ({ ...current,
        kinds: [...keys].filter((key): key is ItemKind => kindOptions.some(option => option.id === key)) }))} options={kindOptions} />
  </div>;
  // The bar covers the search and filters, which keep their space, so rows never move under the pointer between two clicks.
  const controls = library && (viewChoice || !isEmpty) ? <div className={styles.controls} data-toolbar={viewChoice || undefined}>
    {selection.length > 0 && <SelectionBar count={selection.length} actions={selectionMenu(selection, menuContext)} onAction={action => act(action, selection)} onClear={clearSelection} />}
    <div className={styles.filters} inert={selection.length > 0}>
      <div className={styles.search}>
        <SearchBar placeholder="Search notes and files" value={filter.query} onChange={text => setFilter(current => ({ ...current, query: text }))} />
      </div>
      {!viewChoice && kindFilters}
    </div>
  </div> : null;
  const isCut = (item: ListedItem) => held?.mode === 'cut' && held.items.some(ref => itemKey(ref) === itemKey(refOf(item)));
  const body = <>
    {overview?.(mode, { library, words, onLeave: keepFilter, onAddFiles: canDrop ? onAddFiles : null })}
    {!viewChoice && controls}
    {library && isEmpty && !isSearching && <div className={styles.emptyFolder}>
      <p className={styles.empty}>No notes or files yet</p>
      {viewChoice && <Button variant="tonal" icon={<Plus />} onPress={() => { void newNote(); }}>New note</Button>}
    </div>}
    {library && shown.length === 0 && (isSearching ? !hasModules : !isEmpty) && <p className={styles.empty}>{isSearching && textStatus === 'loading' ? 'Searching…' : 'Nothing matches'}</p>}
    {isSearching && textStatus === 'failed' && <InlineNotice tone="error">Couldn’t search the text of notes. Only names were searched.</InlineNotice>}
    {shown.length > 0 && library && <div className={styles.items} data-items onKeyDownCapture={pressKey}
      onPointerDownCapture={event => { byTouch.current = event.pointerType === 'touch'; }} onDragStartCapture={holdDrag}>
      <FileGrid label="Notes and files" mode={mode} selectionMode="multiple" selectionBehavior="replace" selectedKeys={chosen}
        onSelectionChange={keys => setChosen(keys === 'all' ? new Set(byKey.keys()) : keys)} dragAndDropHooks={dragAndDropHooks}>
        {(drawsAll ? shown : shown.slice(0, firstRows)).map(item => {
          const key = itemKey(refOf(item));
          const shared = { mode, isCut: isCut(item), found: found.get(key), menu: itemMenu(item, menuContext), onOpen: () => open(item), onAction: (id: string) => act(id as ItemAction, [item]) };
          return item.type === 'attachment'
            ? <FileRow key={key} id={key} file={item.file} connected={library.connected} {...shared}
              thumbnail={mode === 'grid' && item.file.onDevice ? <ImageThumbnail fileId={item.file.attachment.id} /> : undefined} />
            : <ItemRow key={key} item={item} preview={mode === 'grid' && item.type === 'note' ? texts.get(item.note.note.id)?.plain.slice(0, previewLength) : undefined} availableOffline={offlineOf(item) !== null}
              count={item.type === 'folder' ? countWithin({ moduleId: item.folder.moduleId, folderId: item.folder.id }, library) : 0} {...shared} />;
        })}
      </FileGrid>
    </div>}
  </>;

  const content = <section ref={section} className={styles.files} aria-label={overview ? 'Notes browser' : title ?? 'Notes and files'}
    onContextMenu={rightClick} onClick={clickAway}>
    {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
    <DriveCopyStatus returnFocus={() => section.current?.querySelector<HTMLElement>(viewChoice ? '[aria-label="Add to notes"]' : '[aria-label="Folder actions"]')?.focus()} />
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Try again</Button>}>Couldn’t load notes and files.</InlineNotice>}
    {viewChoice ? <>
      {title && <h2>{title}</h2>}
      <NotesViewTabs label={overview ? 'Notes view' : 'File view'} mode={chosenMode} onModeChange={overview ? setNotesFolderView : setNotesFileView} controls={controls} actions={folderActions} filters={library && kindFilters} continuous={Boolean(overview)}>{body}</NotesViewTabs>
    </> : <>
      <div className={styles.heading}>{title && <h2>{title}</h2>}{folderActions}</div>
      {body}
    </>}
    {actions.dialogs}
    {drive.dialog}
    {naming && <NameDialog presentation={presentation} onClose={() => setNaming(null)} initialName={naming.item ? nameOf(naming.item) : ''}
      title={naming.item ? `Rename ${kindNames[naming.item.type]}` : 'New folder'} label={naming.item ? `${kindLabel(naming.item)} name` : 'Folder name'}
      saveLabel={naming.item ? 'Save' : 'Create'} failure={naming.item ? `Couldn’t rename this ${kindNames[naming.item.type]}. Try again.` : 'Couldn’t create this folder. Try again.'}
      onSave={name => naming.item ? rename(naming.item, name) : createFolder(name, place)} />}
    {moving && library && <MoveToDialog presentation={presentation} items={moving.map(refOf)} from={sharedPlace(moving, library.placement)} library={library} onClose={() => setMoving(null)}
      onMove={to => {
        setMoving(null);
        removing.current = true;
        void moveItems(moving.map(refOf), moving.length === 1 ? nameOf(moving[0]) : null, to).then(moved => { if (!moved) removing.current = false; });
      }} />}
    {menu && <ContextMenu at={menu} label={menu.items.length === 1 ? `Actions for ${nameOf(menu.items[0])}` : menu.items.length ? 'Actions for selected items' : 'Folder actions'}
      items={menu.items.length === 0 ? [{ id: 'new-note', label: 'New note' }, { id: 'new-folder', label: 'New folder' }, { id: 'paste', label: 'Paste', isDisabled: !held }]
        : menu.items.length === 1 ? itemMenu(menu.items[0], menuContext) : groupItemActions(selectionMenu(menu.items, menuContext))}
      onClose={() => setMenu(null)} onAction={id => {
        if (menu.items.length === 0) actOnFolder(id);
        else act(id as ItemAction, menu.items);
      }} />}
  </section>;

  return canDrop
    ? <DropZone className={styles.drop} aria-label="Drop files to add" isDisabled={adding} getDropOperation={types => holdsItems(types) ? 'cancel' : 'copy'}
      onDrop={event => { void drop(event.items); }}>{content}</DropZone>
    : content;
}

// Where the items are, when that is one folder.
function sharedPlace([first, ...others]: readonly ListedItem[], placement: Placement): Place | null {
  const shared = placeOfItem(first, placement);
  return others.map(item => placeOfItem(item, placement))
    .every(place => place.moduleId === shared.moduleId && place.folderId === shared.folderId) ? shared : null;
}

// The search and filters to start with: those left in this history entry when something was opened from it.
function keptFilter(): ItemFilter {
  const kept = v.safeParse(filterSchema, keptInEntry(filterEntry));
  return kept.success ? kept.output : { query: '', kinds: [] };
}

const kindLabel = (item: ListedItem) => ({ folder: 'Folder', note: 'Note', attachment: 'File' })[item.type];

function itemAt(element: Element | null, byKey: ReadonlyMap<string, ListedItem>): ListedItem | null {
  return byKey.get(element?.closest('[data-key]')?.getAttribute('data-key') ?? '') ?? null;
}

/** Whether keys belong to a text field, dialog or menu rather than the list. */
function isElsewhere(element: Element): boolean {
  return element.closest('input, textarea, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"]') !== null;
}

function offlineTarget(item: ListedItem): OfflineTarget {
  const { type, id } = refOf(item);
  return type === 'folder' ? { kind: 'note-folder', id } : { kind: 'file', id };
}

async function createFolder(name: string, { moduleId, folderId }: Place): Promise<void> {
  await folderRepository.create({ id: crypto.randomUUID(), moduleId, parentFolderId: folderId ?? null, name });
}

async function rename(item: ListedItem, name: string): Promise<void> {
  const { type, id } = refOf(item);
  if (type === 'folder') await folderRepository.rename(id, name);
  else if (type === 'note') await noteRepository.rename(id, name);
  else await attachmentRepository.rename(id, name, crypto.randomUUID());
}
