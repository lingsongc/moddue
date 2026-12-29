// The PDF library's side of the viewer: it opens a PDF, shows its pages with text selection, links and found words, and gives
// the viewer's controls plain hooks for the page, the zoom and finding. Nothing outside this folder uses the library.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Copy } from '@keyline-icons/react';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { LinkLayer, linkPlugin } from '@embedpdf/react/link';
import { RenderLayer, renderPlugin } from '@embedpdf/react/render';
import { DocumentGate, useDocuments, Viewer } from '@embedpdf/react/runtime';
import { SearchLayer, searchPlugin, useSearch, useSearchState } from '@embedpdf/react/search';
import { copySelection, SelectionClipboard, SelectionHandles, SelectionLayer, SelectionMenu, selectionPlugin, useSelection } from '@embedpdf/react/selection';
import { Stage, stagePlugin, useStage, useStageState, type Viewpoint } from '@embedpdf/react/stage';
import { Toolbar, ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { showToast } from '../../../components/Toast/toastQueue';
import { canFollowLink } from '../pdfLinks';
import { keepPdfPlace, pdfPlace } from '../pdfPlace';
import { pdfEngine, readPdfBytes, type PdfSource } from './pdfEngine';
import styles from './PdfPages.module.css';

const plugins = () => [stagePlugin({ zoom: { mode: 'automatic' }, minZoom: 0.25, maxZoom: 8 }), renderPlugin(), interactionPlugin(),
  selectionPlugin(), linkPlugin(), searchPlugin()];

type PdfDocumentProps = {
  source: PdfSource;
  name: string;
  loading: ReactNode;
  locked(unlock: (password: string) => Promise<'opened' | 'wrong-password' | 'failed'>): ReactNode;
  /** unreadable: the file couldn't be read from this device, rather than being a PDF that can't be shown. */
  failed(unreadable: boolean): ReactNode;
  children: ReactNode;
};

/** Opens one PDF and shows its children once it is ready. The PDF is let go when this unmounts. */
export function PdfDocument({ source, name, loading, locked, failed, children }: PdfDocumentProps) {
  const [registered] = useState(plugins);
  const [unreadable, setUnreadable] = useState(false);
  const read = async (signal?: AbortSignal) => {
    try {
      return { kind: 'bytes' as const, bytes: await readPdfBytes(source, signal) };
    } catch (error) {
      if (!signal?.aborted) setUnreadable(true);
      throw error;
    }
  };
  return <Viewer engine={pdfEngine()} plugins={registered} initialDocuments={[{ source: read, name }]} fallback={loading} renderError={() => failed(false)}>
    <DocumentGate fallback={loading} locked={({ id }) => <Locked id={id} prompt={locked} />} error={() => failed(unreadable)}>{children}</DocumentGate>
  </Viewer>;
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

export function PdfPages({ fileId, regionRef, children }: { fileId: string; regionRef: Ref<HTMLDivElement>; children?: ReactNode }) {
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
    <Stage className={styles.stage} overlay={<><SelectionMenu><Pressable><CopyBar /></Pressable></SelectionMenu><SelectionHandles /></>}>
      {() => <>
        <RenderLayer />
        <SearchLayer />
        <SelectionLayer />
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

function CopyBar() {
  const selection = useSelection();
  const copy = async () => {
    try {
      if (await copySelection(selection)) selection.clear();
    } catch {
      showToast({ message: 'Couldn’t copy the text. Try again.', tone: 'error' });
    }
  };
  return selection.canCopy() && <Toolbar label="Selected text"><ToolbarButton label="Copy" icon={<Copy />} onPress={() => { void copy(); }}>Copy</ToolbarButton></Toolbar>;
}
