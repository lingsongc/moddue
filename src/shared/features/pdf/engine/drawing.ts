// The pen, the highlighter and the eraser. They are Moddue's own tools, because the library's pen also selects and moves the ink a
// stroke starts on, drops dots and can't drop one cancelled stroke.
import type { Annotation, PageRef } from '@embedpdf/engine';
import type { AnnotationCapability } from '@embedpdf/react/annotation';
import type { InteractionCapability, Tool, ToolPointerEvent } from '@embedpdf/react/interaction';
import { createCapabilityToken, definePlugin, useCapability } from '@embedpdf/react/runtime';
import type { StageCapability } from '@embedpdf/react/stage';
import { showToast } from '../../../components/Toast/toastQueue';
import type { Stroke } from '../domain/strokes';
import { strokeName } from '../domain/drawingStrokes';
import { afterPenUse, createTouchGuard, doFingersDraw, fingerDrawing } from '../fingerDrawing';
import { createErasing } from '../strokeEraser';
import type { HeldShape } from '../heldShape';
import { createStrokeGroups, type DrawingStyle, type ShapedStroke, type StrokeGroup } from '../strokeGroups';
import { inkFields, shapeFields } from './annotationMapping';

export type DrawingTool = DrawingStyle['kind'] | 'eraser';
export type DrawingStyles = Record<DrawingStyle['kind'], Omit<DrawingStyle, 'kind'>>;
export const drawingToolIds: Record<DrawingTool, string> = { pen: 'moddue-pen', highlighter: 'moddue-highlighter', eraser: 'moddue-eraser' };

type Ink = Extract<Annotation, { subtype: 'ink' }>;
type Changes = Pick<Parameters<Parameters<typeof definePlugin>[0]['create']>[0]['changes'], 'hold' | 'group' | 'reserveObjectNumbers'>;
type Viewer = { annotation: AnnotationCapability; interaction: InteractionCapability; stage: StageCapability; region: HTMLElement };

/** How far the eraser reaches on screen, in CSS pixels. */
const eraserReach = 8;
/** How far a pen held still may tremble on screen, in CSS pixels. */
const heldWithin = 4;
const addFailed = 'Couldn’t add this drawing. Try drawing it again.';

const DrawingToken = createCapabilityToken<Drawing>('drawing');
export const drawingPlugin = () => definePlugin({ id: 'drawing', token: DrawingToken, scope: 'document', create: ctx => ({ api: createDrawing(ctx.changes) }) });
export const useDrawing = () => useCapability(DrawingToken);

export type Drawing = ReturnType<typeof createDrawing>;

function createDrawing(changes: Changes) {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach(listener => listener());
  /** Strokes on their way to the page, still shown by the drawing layer. */
  const leaving = new Set<StrokeGroup<PageRef> & { held?: HeldShape }>();
  /** Strokes put on the page only for Undo to bring back, by name, until their shape takes their place. */
  const replaced = new Set<string>();
  const writes = new Set<Promise<unknown>>();
  /** Drawings whose first stroke the page hasn't reported yet, by ID. */
  const made = new Map<string, StrokeGroup<PageRef>>();
  /** Strokes still to be put on the page. */
  const queue: (() => void)[] = [];
  let queueTimer: ReturnType<typeof setTimeout> | undefined;
  let viewer: Viewer | null = null;
  let styles: DrawingStyles | null = null;
  let eraser: { inks: readonly Ink[]; erasing: ReturnType<typeof createErasing>; hold: ReturnType<Changes['hold']> } | null = null;

  const track = (write: Promise<unknown>, problem: string) => {
    const done = write.catch(() => showToast({ message: problem, tone: 'error' })).finally(() => { writes.delete(done); changed(); });
    writes.add(done);
  };

  // On a page full of writing each new stroke takes a moment, so they go one at a time and never while the next is being drawn.
  const writeSoon = () => {
    clearTimeout(queueTimer);
    if (queue.length === 0 || groups.drawn()?.current) return;
    queueTimer = setTimeout(() => { queue.shift()?.(); writeSoon(); }, 16);
  };
  const writeNow = () => {
    clearTimeout(queueTimer);
    while (queue.length > 0) queue.shift()!();
  };

  const groups = createStrokeGroups<PageRef>({
    now: () => performance.now(),
    after(delay, run) {
      const timer = setTimeout(run, delay);
      return () => clearTimeout(timer);
    },
    save(group) {
      if (!viewer) return;
      const { annotation } = viewer;
      const id = crypto.randomUUID();
      made.set(id, group);
      writeNow();
      // Each stroke by itself, so each is a step to undo.
      group.strokes.forEach((stroke, number) => {
        const alone = { ...group, strokes: [stroke] };
        const leave = () => { leaving.delete(alone); changed(); };
        leaving.add(alone);
        queue.push(() => {
          const before = annotation.list().length;
          track(annotation.create(group.page, { nm: strokeName(id, number), ...inkFields(group.style, stroke) }).finally(leave), addFailed);
          // Shown by both, a highlighter would look darker for a moment.
          if (annotation.list().length > before) leave();
        });
      });
      // The first one has the whole drawing stored, so nothing is lost while the others wait.
      queue.shift()?.();
      writeSoon();
    },
    saveShaped(shaped) {
      if (!viewer) return;
      const shown = { page: shaped.page, style: shaped.style, strokes: [], held: shaped.shape };
      leaving.add(shown);
      writeNow();
      track(putShaped(viewer.annotation, shaped, () => { leaving.delete(shown); changed(); }), addFailed);
    },
    onHeld: changed,
  });

  /** Adds the stroke as it was drawn and then its shape in its place, so the first Undo brings back the stroke. */
  const putShaped = async (annotation: AnnotationCapability, { page, style, stroke, shape }: ShapedStroke<PageRef>, leave: () => void) => {
    const draw = (id: string, points: Stroke) => {
      made.set(id, { page, style, strokes: [points] });
      return annotation.create(page, { nm: strokeName(id, 0), ...inkFields(style, points) });
    };
    const id = crypto.randomUUID(), name = strokeName(id, 0);
    replaced.add(name);
    try {
      const { annotation: drawn } = await draw(id, stroke);
      // With a number in hand the library adds the shape at once, which one step to undo needs.
      await changes.reserveObjectNumbers(1);
      // The shape comes first, because the library reports any later addition in a group as failed.
      const steps = changes.group({ key: 'drawing.shape' }, () => [
        shape.kind === 'line' ? draw(crypto.randomUUID(), shape.stroke) : annotation.create(page, shapeFields(shape.kind, style, shape.box)),
        annotation.delete(drawn.ref)]);
      leave();
      await Promise.all(steps);
    } finally {
      replaced.delete(name);
      leave();
    }
  };

  /** A distance on screen in points of the page. */
  const onPage = (page: PageRef, pixels: number) => {
    const inch = viewer!.stage.pageRectToViewport(page, { x: 0, y: 0, width: 72, height: 72 });
    return inch ? pixels * 72 / inch.width : pixels;
  };
  const startErasing = (page: PageRef) => {
    const { annotation } = viewer!;
    const inks = annotation.list().filter((shown): shown is Ink =>
      shown.subtype === 'ink' && shown.page.objectNumber === page.objectNumber && annotation.canUpdate(shown.ref));
    eraser = { inks, hold: changes.hold({ key: 'drawing.erase' }),
      erasing: createErasing(inks.map(({ inkList: [points], strokeWidth }) => ({ width: strokeWidth, points })), onPage(page, eraserReach)) };
  };
  const erase = ({ page, point }: ToolPointerEvent) => {
    // Another change sends what was held, so the rest of the drag starts again from what is left.
    if (!eraser || eraser.hold.change && !eraser.hold.open) { endErasing(true); startErasing(page); }
    const { erasing, hold, inks } = eraser!;
    if (!erasing.over(point)) return;
    hold.set(erasing.erased().map(number => ({ type: 'annotations.delete' as const, ref: inks[number].ref })));
  };
  function endErasing(isKept: boolean) {
    const ended = eraser;
    eraser = null;
    if (!ended) return;
    if (!isKept) { ended.hold.cancel(); return; }
    ended.hold.send();
    if (ended.hold.change) track(ended.hold.change.result, 'Couldn’t erase this. Try again.');
  }

  const isTool = (id: string) => Object.values(drawingToolIds).includes(id);
  /** Read at each touch, because registering a tool again would lose the stroke being drawn with it. */
  const touchable = (tool: Omit<Tool, 'touch' | 'cursor'>): Tool => ({ ...tool, cursor: 'crosshair',
    // Left out, the library would copy the tool and with it one answer for touch.
    enables: new Set(),
    get touch() { return doFingersDraw(fingerDrawing.get()) ? 'draw' : 'tap'; } }) as Tool;
  /** Whether a press draws or erases; the tap or long press of a finger that scrolls reaches the tool too. */
  const begins = ({ pointerType }: ToolPointerEvent) => {
    if (pointerType === 'touch' && !doFingersDraw(fingerDrawing.get())) return false;
    // Undo can select something meanwhile, and Delete would then remove it.
    viewer?.annotation.selection.clear();
    return true;
  };
  const strokeTool = (kind: DrawingStyle['kind']) => touchable({
    id: drawingToolIds[kind],
    onPointerDown(event) {
      if (!styles || !begins(event)) return false;
      groups.press(event.page, [event.point.x, event.point.y], { kind, ...styles[kind] }, onPage(event.page, heldWithin));
      changed();
      return true;
    },
    onPointerMove({ point }) { groups.move([point.x, point.y]); changed(); },
  });
  const eraserTool = touchable({
    id: drawingToolIds.eraser,
    onPointerDown(event) {
      if (!begins(event)) return false;
      startErasing(event.page);
      erase(event);
      return true;
    },
    onPointerMove: erase,
  });

  return {
    /** Adds the tools to the open viewer; returns what to do when it is let go. */
    connect(opened: Viewer): () => void {
      viewer = opened;
      const { interaction, annotation, region } = opened;
      const tools = [strokeTool('pen'), strokeTool('highlighter'), eraserTool].map(tool => interaction.registerTool(tool, { replace: true }));
      const { handles } = annotation.getSettings().chrome;
      const stops = [
        ...tools,
        // A tool is told of a cancelled gesture as if it had ended, so these tell the two apart.
        interaction.onGestureEnded(({ toolId }) => { if (isTool(toolId)) { groups.lift(); endErasing(true); changed(); writeSoon(); } }),
        interaction.onGestureCancelled(({ toolId, pointerType }) => {
          if (!isTool(toolId)) return;
          // Only a finger is cancelled on purpose, by a second one that starts to scroll or zoom.
          if (pointerType === 'touch') groups.cancel(); else groups.lift();
          endErasing(pointerType !== 'touch');
          changed();
          writeSoon();
        }),
        interaction.onToolChanged(() => { groups.finish(); writeNow(); endErasing(true); changed(); }),
        // A stretched drawing goes back to its size, and several marks at once would stretch a picture, so those are offered no handles.
        annotation.onSelectionChanged(() => {
          const selected = annotation.selection.getSelected();
          const isFixed = selected.some(({ subtype }) => subtype === 'ink' || subtype === 'stamp' && selected.length > 1);
          const { size, hitSize } = isFixed ? { size: 0, hitSize: 0 } : handles;
          if (annotation.getSettings().chrome.handles.hitSize !== hitSize) annotation.updateSettings({ chrome: { handles: { size, hitSize } } });
        }),
        guardTouches(region),
      ];
      return () => { groups.finish(); writeNow(); endErasing(true); stops.forEach(stop => stop()); if (viewer === opened) viewer = null; };
    },
    setStyles(next: DrawingStyles) {
      if (styles) groups.finish();
      styles = next;
      changed();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** What the drawing layer shows, oldest first. */
    drawn: () => {
      const group = groups.drawn();
      return [...[...leaving].map(left => ({ held: null, ...left, current: null })), ...group ? [group] : []];
    },
    /** Whether a mark on the page isn't to be seen, because a shape is taking its place. */
    isReplaced: (name: string | null | undefined) => !!name && replaced.has(name),
    hasUnfinished: () => groups.drawn() !== null || queue.length > 0 || writes.size > 0,
    /** Ends the drawing and waits until the page has everything drawn and erased. */
    async finish() {
      groups.finish();
      writeNow();
      endErasing(true);
      changed();
      await Promise.all(writes);
    },
    /** All strokes of a drawing the page now reports for the first time. */
    takeMade(id: string) {
      const group = made.get(id);
      made.delete(id);
      return group;
    },
    /** The strokes that may be under the eraser. */
    erasing: (): string[] => eraser?.inks.flatMap(({ nm }) => nm ? [nm] : []) ?? [],
  };
}

/** The library ignores a pen while a finger or palm is down, so touches the pen rules out never reach it. */
function guardTouches(region: HTMLElement): () => void {
  const guard = createTouchGuard(() => performance.now());
  const places = new Map<number, PointerEvent>();
  const stop = (event: PointerEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const down = (event: PointerEvent) => {
    const target = event.target as Element;
    // Buttons over the pages work right after writing too.
    if (!event.isTrusted || !region.contains(target) || target.closest('button, [role=toolbar]')) return;
    if (event.pointerType === 'pen') fingerDrawing.set(afterPenUse(fingerDrawing.get()));
    const { ignore, cancel } = guard.down({ id: event.pointerId, type: event.pointerType });
    for (const id of cancel) {
      const { clientX, clientY, target: touched } = places.get(id) ?? event;
      touched?.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, pointerType: 'touch', bubbles: true, clientX, clientY }));
    }
    if (ignore) stop(event); else places.set(event.pointerId, event);
  };
  const move = (event: PointerEvent) => { if (event.isTrusted && guard.move({ id: event.pointerId, type: event.pointerType }).ignore) stop(event); };
  const up = (event: PointerEvent) => {
    if (!event.isTrusted) return;
    places.delete(event.pointerId);
    if (guard.up({ id: event.pointerId, type: event.pointerType }).ignore) stop(event);
  };
  const handlers = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]] as const;
  handlers.forEach(([name, handler]) => window.addEventListener(name, handler, true));
  return () => handlers.forEach(([name, handler]) => window.removeEventListener(name, handler, true));
}
