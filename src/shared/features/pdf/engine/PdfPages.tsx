// The PDF library's side of the viewer: it opens a PDF, shows its pages with text selection, annotations, links and found words, and gives
// the viewer's controls plain hooks for the page, the zoom and finding. Nothing outside this folder uses the library.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Copy } from '@keyline-icons/react';
import type { ClientDocumentSync } from '@embedpdf/engine';
import { AnnotationLayer, annotationPlugin, useAnnotation, useAnnotationState, type AnnotationLayerProps, type AnnotationRenderer } from '@embedpdf/react/annotation';
import { fontsPlugin } from '@embedpdf/react/fonts';
import { historyPlugin } from '@embedpdf/react/history';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { LinkLayer, linkPlugin } from '@embedpdf/react/link';
import { RenderLayer, renderPlugin } from '@embedpdf/react/render';
import { clientSync, DocumentGate, useDocuments, Viewer } from '@embedpdf/react/runtime';
import { SearchLayer, searchPlugin, useSearch, useSearchState } from '@embedpdf/react/search';
import { copySelection, SelectionClipboard, SelectionHandles, SelectionLayer, SelectionMenu, selectionPlugin, useSelection } from '@embedpdf/react/selection';
import { Stage, stagePlugin, useStage, useStageState, type Viewpoint } from '@embedpdf/react/stage';
import { Toolbar, ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { showToast } from '../../../components/Toast/toastQueue';
import { canFollowLink } from '../pdfLinks';
import type { PdfPictures } from '../pdfPictures';
import { keepPdfPlace, pdfPlace } from '../pdfPlace';
import { trackAnnotationActivity } from './annotationActivity';
import { annotationNames } from '../annotationNames';
import { AnnotationIcon } from '../components/AnnotationIcon';
import { annotationScope, noteIn } from './annotationMapping';
import { toolSettings, useTextMarks } from './annotationTools';
import { createAnnotationView, type AnnotationView } from './annotationView';
import { drawingPlugin, useDrawing } from './drawing';
import { CommentMarker } from './CommentMarker';
import { DrawingLayer } from './DrawingLayer';
import { InkMark } from './InkMark';
import { MissingPictures } from './MissingPictures';
import { NotedMark } from './NotedMark';
import { pdfEngine, readPdfBytes, type PdfSource } from './pdfEngine';
import { pdfRulesPlugin, useCanAnnotate } from './pdfRules';
import styles from './PdfPages.module.css';

const annotationRenderers: AnnotationRenderer[] = [
  { id: 'comment', for: ({ subtype }) => subtype === 'text', component: CommentMarker },
  { id: 'noted', for: mark => mark.subtype !== 'ink' && noteIn(mark) !== null, component: NotedMark, scale: false },
  // Drawn at its size on screen, like the drawing layer.
  { id: 'ink', for: ({ subtype }) => subtype === 'ink', component: InkMark, scale: false },
];

/** The library's handles, except that a picture has none on its sides, which would change its proportions. */
const annotationParts: AnnotationLayerProps['components'] = { Handle({ at, size, kind }) {
  const isPicture = useAnnotationState().selected.some(({ subtype }) => subtype === 'stamp');
  return isPicture && kind === 'side' ? null : <span className={styles.handle} style={{ left: at.x, top: at.y, inlineSize: size, blockSize: size }} />;
} };

const plugins = () => [stagePlugin({ zoom: { mode: 'automatic' }, minZoom: 0.25, maxZoom: 8 }), renderPlugin(), interactionPlugin(),
  selectionPlugin(), linkPlugin(), searchPlugin(), historyPlugin({ limit: 500 }), fontsPlugin(), pdfRulesPlugin(), drawingPlugin(),
  // A record has no place for a turned annotation.
  annotationPlugin({ chrome: { rotationHandle: { enabled: false }, outline: { width: 2 }, handles: { shape: 'circle', size: 12 } }, afterCreate: { select: false }, snap: { alignment: false, rotation: false }, tools: toolSettings })];

type PdfDocumentProps = {
  fileId: string;
  source: PdfSource;
  name: string;
  /** Called once the PDF is ready, unless it forbids annotations; returns what to do when it is let go. */
  connectAnnotations(view: AnnotationView): () => void;
  pictures: PdfPictures;
  loading: ReactNode;
  locked(unlock: (password: string) => Promise<'opened' | 'wrong-password' | 'failed'>): ReactNode;
  /** unreadable: the file couldn't be read from this device, rather than being a PDF that can't be shown. */
  failed(unreadable: boolean): ReactNode;
  children: ReactNode;
};

/** Opens one PDF and shows its children once it is ready. The PDF is let go when this unmounts. */
export function PdfDocument({ fileId, source, name, connectAnnotations, pictures, loading, locked, failed, children }: PdfDocumentProps) {
  const [registered] = useState(plugins);
  const [unreadable, setUnreadable] = useState(false);
  // New for each opening, so annotations already in a file, even one saved from Moddue, are never taken for the person's own.
  const [identity] = useState(() => ({ userId: crypto.randomUUID() }));
  const sync = useRef<ClientDocumentSync>(null);
  const [connection] = useState(() => clientSync(opened => { sync.current = opened.sync; }));
  const read = async (signal?: AbortSignal) => {
    try {
      return { kind: 'bytes' as const, bytes: await readPdfBytes(source, signal) };
    } catch (error) {
      if (!signal?.aborted) setUnreadable(true);
      throw error;
    }
  };
  return <Viewer engine={pdfEngine()} plugins={registered} scope={annotationScope} identity={identity} sync={connection}
    initialDocuments={[{ source: read, name }]} fallback={loading} renderError={() => failed(false)}>
    <DocumentGate fallback={loading} locked={({ id }) => <Locked id={id} prompt={locked} />} error={() => failed(unreadable)}>
      <Annotations fileId={fileId} userId={identity.userId} sync={sync} connect={connectAnnotations} pictures={pictures} />
      {children}
    </DocumentGate>
  </Viewer>;
}

function Annotations({ fileId, userId, sync, connect, pictures }: {
  fileId: string; userId: string; sync: RefObject<ClientDocumentSync | null>; connect: PdfDocumentProps['connectAnnotations']; pictures: PdfPictures;
}) {
  const annotation = useAnnotation();
  const canAnnotate = useCanAnnotate();
  const documents = useDocuments();
  const drawing = useDrawing();
  const connected = useRef<() => void>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    clearTimeout(leaving.current);
    if (!connected.current && sync.current && canAnnotate) {
      const { activity, stop } = trackAnnotationActivity(annotation, drawing.erasing);
      const disconnect = connect(createAnnotationView({ sync: sync.current, pages: documents.listPages(), attachmentId: fileId, userId, activity, drawingOf: drawing.takeMade, pictures,
        onLeftOut: () => showToast({ message: 'Couldn’t keep this annotation. Try a smaller one.', tone: 'error' }) }));
      connected.current = () => { disconnect(); stop(); };
    }
    // A moment later, because in development React leaves and returns at once, and two connections would each save every edit.
    return () => { leaving.current = setTimeout(() => { connected.current?.(); connected.current = null; }); };
  }, [annotation, canAnnotate, documents, drawing, fileId, userId, sync, connect, pictures]);
  return null;
}

function Locked({ id, prompt }: { id: string; prompt: PdfDocumentProps['locked'] }) {
  const documents = useDocuments();
  return prompt(async password => {
    try {
      await documents.unlock(id, { password });
      return 'opened';
    } catch (error) {
      return (error as { code?: string }).code === 'permission-denied' ? 'wrong-password' : 'failed';
    }
  });
}

export function usePdfView() {
  const stage = useStage();
  const state = useStageState();
  return {
    pageIndex: state.currentPageIndex, pageCount: state.pageCount, zoom: state.zoomLevel,
    canZoomIn: stage.canZoomIn(), canZoomOut: stage.canZoomOut(),
    zoomIn: () => stage.zoomIn(), zoomOut: () => stage.zoomOut(), fitWidth: () => stage.fitWidth(),
    goToPage: (index: number) => stage.goToPage(index),
  };
}

export function usePdfSearch() {
  const search = useSearch();
  const state = useSearchState();
  const text = state.query?.text ?? '';
  const isFound = state.hitCount > 0;
  // The library marks the first match without going to it.
  useEffect(() => { if (text && isFound) search.revealActiveHit(); }, [search, text, isFound]);
  useEffect(() => () => search.clear(), [search]);
  return {
    count: state.hitCount, current: state.activeHitIndex + 1, status: state.status,
    find: (query: string) => { void search.search({ text: query }).catch(() => {}); },
    next: () => { search.nextHit(); }, previous: () => { search.previousHit(); },
  };
}

export function PdfPages({ fileId, pictures, regionRef, children }: { fileId: string; pictures: PdfPictures; regionRef: Ref<HTMLDivElement>; children?: ReactNode }) {
  const stage = useStage();
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = pdfPlace(fileId);
    if (place) stage.goToPage(place.pageIndex, { viewpoint: place.view as Viewpoint, behavior: 'instant' });
    const keep = () => keepPdfPlace(fileId, { pageIndex: stage.getCurrentPageIndex(), view: stage.getViewpoint() });
    // A chosen zoom only counts as a setting once the pages have finished gliding to it.
    const stops = [stage.onCameraChanged(keep), stage.onMotionEnded(keep), stage.onSettingsChanged(keep)];
    return () => stops.forEach(stop => stop());
  }, [fileId, stage]);

  // Keys scroll as soon as the pages are there, and focus isn't left on Close when they replace the password prompt.
  useEffect(() => { if (!document.activeElement?.closest('[role=menu]')) region.current?.focus(); }, []);

  const keys = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const page = stage.getViewportSize().height * 0.9;
    const moves: Record<string, () => void> = {
      ArrowDown: () => stage.scrollBy({ top: 60 }), ArrowUp: () => stage.scrollBy({ top: -60 }),
      ArrowRight: () => stage.scrollBy({ left: 60 }), ArrowLeft: () => stage.scrollBy({ left: -60 }),
      PageDown: () => stage.scrollBy({ top: page }), PageUp: () => stage.scrollBy({ top: -page }),
      ' ': () => stage.scrollBy({ top: event.shiftKey ? -page : page }),
      Home: () => stage.goToFirstPage(), End: () => stage.goToLastPage(),
      '+': () => stage.zoomIn(), '=': () => stage.zoomIn(), '-': () => stage.zoomOut(),
    };
    if (!moves[event.key]) return;
    event.preventDefault();
    moves[event.key]();
  };
  const setRegion = (element: HTMLDivElement | null) => {
    region.current = element;
    if (typeof regionRef === 'function') regionRef(element);
    else if (regionRef) regionRef.current = element;
  };
  return <div ref={setRegion} className={styles.region} role="region" aria-label="PDF pages" tabIndex={0} onKeyDown={keys}>
    <Stage className={styles.stage} overlay={<><SelectionMenu><Pressable><SelectedTextBar /></Pressable></SelectionMenu><SelectionHandles /></>}>
      {() => <>
        <RenderLayer />
        <SearchLayer />
        <SelectionLayer />
        <MissingPictures pictures={pictures} />
        <AnnotationLayer renderers={annotationRenderers} components={annotationParts} />
        <DrawingLayer />
        {/* A link left out has no address the browser could open by itself either. */}
        <LinkLayer renderLink={({ link, native }) => canFollowLink(link.target) ? native : <></>} />
      </>}
    </Stage>
    <SelectionClipboard target={region} />
    {children}
  </div>;
}

// The library stops presses over the pages before they reach React's root, so buttons there wouldn't work. React also listens
// on a portal's container, which is below where they are stopped.
function Pressable({ children }: { children: ReactNode }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return <div ref={setContainer}>{container && createPortal(children, container)}</div>;
}

function SelectedTextBar() {
  const selection = useSelection();
  const { kinds, mark } = useTextMarks();
  const copy = async () => {
    try {
      if (await copySelection(selection)) selection.clear();
    } catch {
      showToast({ message: 'Couldn’t copy the text. Try again.', tone: 'error' });
    }
  };
  if (kinds.length === 0 && !selection.canCopy()) return null;
  return <Toolbar label="Selected text">
    {kinds.map(kind => <ToolbarButton key={kind} label={annotationNames[kind]} icon={<AnnotationIcon kind={kind} />} onPress={() => { void mark(kind); }} />)}
    {selection.canCopy() && <ToolbarButton label="Copy" icon={<Copy />} onPress={() => { void copy(); }} />}
  </Toolbar>;
}
