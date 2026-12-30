// The library's annotation tools as plain hooks for the viewer's controls: choosing a tool, what is selected or typed in, undo,
// and changing or deleting an annotation by its ID.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { Annotation } from '@embedpdf/engine';
import { useAnnotation, useAnnotationState, type AnnotationCapability } from '@embedpdf/react/annotation';
import { useFonts } from '@embedpdf/react/fonts';
import { useHistory, useHistoryState } from '@embedpdf/react/history';
import { useInteraction, useInteractionState, type Tool } from '@embedpdf/react/interaction';
import { useDocuments } from '@embedpdf/react/runtime';
import { useStage } from '@embedpdf/react/stage';
import type { MarkStyles } from '../annotationStyles';
import { showToast } from '../../../components/Toast/toastQueue';
import { maximumAnnotationText, type AnnotationKind } from '../domain/annotation';
import { stepPastBlanks } from '../historySteps';
import { newPictureBox } from '../pictureFrame';
import { authorOf, growBox, kindOf, noteIn, refKey, turnOn } from './annotationMapping';
import { drawingToolIds, useDrawing } from './drawing';
import { keepPictureProportions, sizeOf } from './pictureResizing';
import { useCanAnnotate } from './pdfRules';

/** What the toolbar chooses between. */
export type ToolKind = Exclude<AnnotationKind, 'polygon' | 'polyline' | 'picture'> | 'eraser';
const shapeTools = { rectangle: 'square', ellipse: 'circle', line: 'line', arrow: 'moddue-arrow' } as const;
const libraryTools = { ...shapeTools, highlight: 'highlight', underline: 'underline', strikethrough: 'strikeout', comment: 'note', textBox: 'free-text' } as const;
const toolIds: Record<ToolKind, string> = { ...libraryTools, ...drawingToolIds };
const kinds = Object.keys(toolIds) as ToolKind[];
const textMarks = ['highlight', 'underline', 'strikethrough'] as const;

// A drag from a mark already there would select it if the tool could also edit.
const shapeDrawing = { enables: ['annotation-draw'], ghost: false as const, clickCreate: false as const, afterCreate: { select: true, tool: 'default' as const } };
/** How the library makes new annotations, so they look the same before and after they are stored. */
export const toolSettings = [
  // The library's own preview can only have its own icon, so CommentPointer shows where a comment goes instead.
  { id: 'note', defaults: { icon: 'comment' }, ghost: false, afterCreate: { select: true, tool: 'default' } },
  { id: 'free-text', defaults: { fontFamily: 'helvetica', strokeWidth: 0 }, afterCreate: { select: true, editText: true, tool: 'default' } },
  { id: 'square', ...shapeDrawing }, { id: 'circle', ...shapeDrawing }, { id: 'line', ...shapeDrawing },
  { id: shapeTools.arrow, extends: 'line', defaults: { lineEndings: { start: 'none', end: 'open-arrow' } }, ...shapeDrawing },
] as const;

/** Where a comment is on screen, for its editor to open beside. */
export type ScreenPlace = { x: number; y: number; height: number };
/** What the toolbar changes about a mark. */
export type MarkChange = { colour?: string; textSize?: number; width?: number };
export type CommentPress = { id: string; text: string; author: string | null; at: ScreenPlace };
/** A note that came with the PDF, which can only be read. */
export type PdfNote = Pick<CommentPress, 'text' | 'author' | 'at'>;

/** The marks offered for selected text, or none where the PDF forbids them. */
export function useTextMarks() {
  const annotation = useAnnotation();
  return { kinds: useCanAnnotate() ? textMarks : [], mark: (kind: typeof textMarks[number]) => annotation.createFromSelection(toolIds[kind]) };
}

const byId = (annotation: AnnotationCapability, id: string) => annotation.list().find(({ nm }) => nm === id) ?? null;
const markOf = (shown: Annotation) => {
  const kind = kindOf(shown);
  if (!kind || !shown.nm) return null;
  const isBox = shown.subtype === 'free-text';
  const colour = isBox ? shown.fontColor : 'color' in shown ? shown.color : null;
  return { id: shown.nm, kind, colour: String(colour ?? '').toLowerCase(), textSize: isBox ? shown.fontSize ?? null : null,
    width: !isBox && 'strokeWidth' in shown ? shown.strokeWidth : null, hasNote: noteIn(shown) !== null };
};
const restyled = (shown: Annotation, { colour, textSize: fontSize, width }: MarkChange) => ({
  ...colour && { color: colour, ...shown.subtype === 'free-text' && { fontColor: colour } }, ...fontSize && { fontSize }, ...width && { strokeWidth: width },
  ...fontSize && shown.subtype === 'free-text' && { box: growBox(shown.box, Math.max(shown.box.height, textHeight(shown.contents ?? '', fontSize, shown.box.width)), shown.rotation ?? 0) },
});
const isBlank = (box: Annotation) => !box.contents?.trim();

export function useAnnotationTools(styles: MarkStyles, region: RefObject<HTMLDivElement | null>) {
  const annotation = useAnnotation();
  const interaction = useInteraction();
  const history = useHistory();
  const stage = useStage();
  const documents = useDocuments();
  const { selected, editing } = useAnnotationState();
  const { activeToolId } = useInteractionState();
  const { canUndo, canRedo } = useHistoryState();
  const canMark = useCanAnnotate();
  const { colours, textSize, widths } = styles;
  const drawing = useDrawing();
  const isDrawingUnfinished = useSyncExternalStore(drawing.subscribe, drawing.hasUnfinished);

  useEffect(() => region.current && canMark ? drawing.connect({ annotation, interaction, stage, region: region.current }) : undefined,
    [drawing, annotation, interaction, stage, region, canMark]);
  useEffect(() => drawing.setStyles({ pen: { colour: colours.pen, width: widths.pen }, highlighter: { colour: colours.highlighter, width: widths.highlighter } }),
    [drawing, colours.pen, widths.pen, colours.highlighter, widths.highlighter]);

  useEffect(() => {
    for (const kind of Object.keys(libraryTools) as (keyof typeof libraryTools)[]) {
      annotation.tools.updateDefaults(toolIds[kind], kind === 'textBox' ? { color: colours.textBox, fontColor: colours.textBox, fontSize: textSize } : { color: colours[kind], ...kind in shapeTools && { strokeWidth: widths[kind as keyof typeof shapeTools] } });
    }
  }, [annotation, colours, textSize, widths]);

  // The library also lets these select, so marking text from a place already marked would pick the old mark up instead. Never
  // undone, because taking a tool out doesn't bring the library's own back.
  useEffect(() => {
    for (const kind of textMarks) interaction.registerTool({ ...interaction.getTool(toolIds[kind])!, enables: new Set(['text-select']) } as Tool, { replace: true });
  }, [interaction]);

  useTextBoxes(annotation, region);
  useEffect(() => keepPictureProportions(annotation, interaction, stage), [annotation, interaction, stage]);

  const place = usePlace(region);

  const hasBlank = () => annotation.list().some(shown => (shown.subtype === 'text' || shown.subtype === 'free-text') && isBlank(shown)
    && annotation.canUpdate(shown.ref) && annotation.text.getEditing()?.ref !== shown.ref);
  const own = selected.filter(({ ref }) => annotation.canUpdate(ref));
  return {
    canMark,
    /** Whether something is being drawn or erased, or waits for the pen to rest. Read when asked, not when shown. */
    isDrawing: drawing.hasUnfinished,
    finishDrawing: drawing.finish,
    tool: kinds.find(kind => toolIds[kind] === activeToolId) ?? null,
    canUndo: canUndo || isDrawingUnfinished, canRedo,
    /** How many annotations that can be changed are selected; ones already in the file can't be. */
    selectedCount: own.length,
    /** Those of them that the toolbar can restyle. */
    selectedMarks: own.map(markOf).filter(mark => mark !== null),
    hasSelection: selected.length > 0,
    /** The text box being typed in, and its text. */
    typing: editing ? editing.contents ?? '' : null,

    async chooseTool(kind: ToolKind | null) {
      // The library takes the next press on the page to end typing, so the tool would seem not to work.
      if (annotation.text.getEditing()) await annotation.text.end();
      annotation.selection.clear();
      if (kind) interaction.activateTool(toolIds[kind]); else interaction.activateDefaultTool();
    },
    /** Puts a picture in the middle of what is seen of the current page, and selects it. Each further one of several is a little lower. */
    async addPicture(id: string, image: { bytes: Uint8Array<ArrayBuffer>; width: number; height: number }, position: number) {
      const current = stage.getCurrentPage(), seen = stage.listVisiblePages().find(({ ref }) => ref.objectNumber === current?.objectNumber);
      const page = documents.listPages().find(({ ref }) => ref.objectNumber === current?.objectNumber);
      if (!seen || !page) throw new Error('No page is in view');
      const { x, y, width, height } = seen.visibleRect, turn = turnOn(page), step = position * 16;
      const box = newPictureBox(image, { x: x + width / 2 + step, y: y + height / 2 + step }, sizeOf(seen), turn);
      const { annotation: added } = await annotation.create(page.ref, { subtype: 'stamp', nm: id, box, fit: 'contain', ...turn && { rotation: turn } }, { appearance: image.bytes.slice() });
      annotation.selection.select([added.ref]);
    },
    async undo() {
      await drawing.finish();
      await stepPastBlanks(() => history.undo(), () => history.canUndo(), hasBlank);
    },
    redo: () => stepPastBlanks(() => history.redo(), () => history.canRedo(), hasBlank),

    /** Changes one annotation, or without an ID all the selected ones, as one step to undo. */
    async restyle(id: string | null, change: MarkChange) {
      if (id === null) { await annotation.selection.update(shown => restyled(shown, change)); return; }
      const shown = byId(annotation, id);
      if (shown) await annotation.update(shown.ref, restyled(shown, change));
    },
    async setText(id: string, contents: string) {
      const shown = byId(annotation, id);
      if (!shown) throw new Error('The comment is no longer on the page.');
      await annotation.update(shown.ref, { contents });
    },
    isComment: (id: string) => byId(annotation, id)?.subtype === 'text',
    hasNote: (id: string) => !!byId(annotation, id)?.contents,
    async remove(id: string) {
      const shown = byId(annotation, id);
      if (shown) await annotation.delete(shown.ref);
    },
    removeSelected: () => annotation.selection.delete(),
    type(id: string) {
      const shown = byId(annotation, id);
      if (shown) annotation.text.begin(shown.ref);
    },
    endTyping: () => annotation.text.end(),
    /** Puts the cursor back at the end of the text box being typed in. */
    returnToText() {
      const box = region.current?.querySelector<HTMLElement>('[contenteditable]:not([contenteditable=false])');
      if (!box) return;
      box.focus();
      window.getSelection()?.selectAllChildren(box);
      window.getSelection()?.collapseToEnd();
    },
    clearSelection: () => annotation.selection.clear(),
    placeOf(id: string): CommentPress | null {
      const shown = byId(annotation, id);
      return shown && { id, text: shown.contents ?? '', author: authorOf(shown), at: place(shown) };
    },
  };
}
export type AnnotationTools = ReturnType<typeof useAnnotationTools>;

function usePlace(region: RefObject<HTMLDivElement | null>) {
  const stage = useStage();
  return useCallback((shown: Annotation): ScreenPlace => {
    const rect = 'rect' in shown ? stage.pageRectToViewport(shown.page, shown.rect) : null;
    const corner = region.current?.getBoundingClientRect() ?? { x: 0, y: 0 };
    return rect ? { x: corner.x + rect.x, y: corner.y + rect.y, height: rect.height } : { x: corner.x + 16, y: corner.y + 16, height: 0 };
  }, [stage, region]);
}

/** The note badge within a finger's reach of a place on screen. Highlights are drawn behind the page's other layers, so the press itself can't tell. */
function badgeAt(region: HTMLElement, x: number, y: number): string | undefined {
  const reach = 12;
  const near = [...region.querySelectorAll<HTMLElement>('[data-note-of]')].map(badge => {
    const box = badge.getBoundingClientRect();
    return { badge, distance: Math.hypot(x - box.x - box.width / 2, y - box.y - box.height / 2) };
  }).filter(({ distance }) => distance <= reach).sort((a, b) => a.distance - b.distance);
  return near[0]?.badge.dataset.noteOf;
}

/** Calls back when a comment is placed or pressed, or another mark with a note is pressed, but not on a drag; onRead for one that can't be changed. */
export function useCommentPresses(region: RefObject<HTMLDivElement | null>, onPress: (id: string) => void, onRead: (note: PdfNote) => void) {
  const annotation = useAnnotation();
  const interaction = useInteraction();
  const place = usePlace(region);
  const latest = useRef({ onPress, onRead, place });
  useEffect(() => { latest.current = { onPress, onRead, place }; });
  useEffect(() => {
    const element = region.current;
    if (!element) return;
    let start: { x: number; y: number; badge: string | undefined } | null = null, pressedAt = -Infinity;
    const look = () => {
      if (performance.now() - pressedAt > 2000) return;
      const selected = annotation.selection.getSelected();
      const [comment] = selected;
      if (selected.length !== 1) return;
      if (!annotation.canUpdate(comment.ref)) {
        const text = noteIn(comment);
        pressedAt = -Infinity;
        if (text !== null) latest.current.onRead({ text, author: authorOf(comment), at: latest.current.place(comment) });
        return;
      }
      if (comment.subtype !== 'text' && noteIn(comment) === null) return;
      // A comment just placed gets its name a moment later.
      if (!comment.nm) { setTimeout(look, 50); return; }
      pressedAt = -Infinity;
      latest.current.onPress(comment.nm);
    };
    const down = (event: PointerEvent) => {
      // Presses on the bars over the page aren't presses on the comment below them.
      const target = event.target as Element;
      start = event.isPrimary && !target.closest('button, [role=toolbar]') ? { x: event.clientX, y: event.clientY, badge: badgeAt(element, event.clientX, event.clientY) } : null;
      pressedAt = -Infinity;
    };
    const up = (event: PointerEvent) => {
      const from = start;
      start = null;
      if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6) return;
      pressedAt = performance.now();
      // A note's badge is partly outside its mark, where the library takes a press for one on the page.
      const noted = from.badge !== undefined && !kinds.some(kind => toolIds[kind] === interaction.getActiveToolId()) && annotation.list().find(({ ref }) => refKey(ref) === from.badge);
      setTimeout(() => { if (noted) annotation.selection.select([noted.ref]); look(); });
    };
    element.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    const stop = annotation.onSelectionChanged(() => setTimeout(look));
    return () => {
      element.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      stop();
    };
  }, [annotation, interaction, region]);
}

/** The characters of a text box's text that no font here can draw. */
export function useMissingCharacters(text: string | null): readonly string[] {
  const fonts = useFonts();
  const [found, setFound] = useState<{ text: string; missing: readonly string[] }>({ text: '', missing: [] });
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => {
      fonts.resolve({ runs: [{ text, fontFamily: 'helvetica' }] })
        .then(({ missingCharacters }) => setFound({ text, missing: missingCharacters }), () => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [fonts, text]);
  // While the next text is looked up, characters still in it stay named.
  return text ? found.missing.filter(character => text.includes(character)) : [];
}

// A box left empty is taken away, and one with more text than fits grows, because the library cuts the rest off.
function useTextBoxes(annotation: AnnotationCapability, region: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = region.current;
    if (!element) return;
    /** How tall the box must be for its text, in the page's own units. */
    let needed = 0;
    let typed: Annotation | null = annotation.text.getEditing();
    const measure = ({ target }: Event) => {
      const box = typed && annotation.get(typed.ref);
      if (target instanceof HTMLElement && target.isContentEditable && box?.subtype === 'free-text') needed = box.box.height * target.scrollHeight / Math.max(1, target.clientHeight);
    };
    // A record holds plain text of a limited length, and the library would throw away a longer text whole.
    const limit = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLElement) || !box.isContentEditable) return;
      const refuse = () => { event.preventDefault(); event.stopPropagation(); };
      if (event instanceof KeyboardEvent) {
        if ((event.ctrlKey || event.metaKey) && ['b', 'i', 'u'].includes(event.key.toLowerCase())) refuse();
        return;
      }
      if (event instanceof InputEvent && event.inputType.startsWith('format')) { refuse(); return; }
      const added = event instanceof ClipboardEvent ? event.clipboardData?.getData('text/plain') : event instanceof InputEvent ? event.data : null;
      const chosen = window.getSelection()?.toString().length ?? 0;
      if (!added || box.innerText.length - chosen + added.length <= maximumAnnotationText) return;
      refuse();
      showToast({ message: 'A text box can hold up to 10,000 characters.', tone: 'error' });
    };
    const limited = ['keydown', 'beforeinput', 'paste'];
    limited.forEach(type => element.addEventListener(type, limit, true));
    element.addEventListener('input', measure);
    const stop = annotation.onEditingChanged(() => {
      const left = typed && annotation.get(typed.ref);
      typed = annotation.text.getEditing();
      if (left?.subtype === 'free-text' && left.ref !== typed?.ref) {
        if (isBlank(left)) void annotation.delete(left.ref).catch(() => {});
        else if (needed > left.box.height * 1.01) void annotation.update(left.ref, { box: growBox(left.box, needed, left.rotation ?? 0) }).catch(() => {});
      }
      needed = 0;
    });
    return () => {
      limited.forEach(type => element.removeEventListener(type, limit, true));
      element.removeEventListener('input', measure);
      stop();
    };
  }, [annotation, region]);
}

/** How tall text is once wrapped, so a larger size isn't cut off. Arial is as wide as the Helvetica the box is drawn in. */
function textHeight(text: string, size: number, width: number): number {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return 0;
  context.font = `${size}px Arial, Helvetica, sans-serif`;
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let used = 0;
    lines += 1;
    for (const word of paragraph.split(/(?<= )/)) {
      const wide = context.measureText(word).width;
      if (used > 0 && used + context.measureText(word.trimEnd()).width > width) { lines += 1; used = 0; }
      // A word longer than the box breaks inside it.
      lines += Math.max(0, Math.ceil(wide / width) - 1);
      used += wide;
    }
  }
  return lines * size * 1.2;
}
