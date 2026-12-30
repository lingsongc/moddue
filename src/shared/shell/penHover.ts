// Follows a pen held over the app. Android tells the page nothing when the pen is taken away, but while it is near, even held still,
// moves keep coming; so once they stop, the pen has gone.
const goneAfter = 300;

type PenHover = { onMove(event: PointerEvent): void; onGone(last: PointerEvent): void };

export function watchPenHover(element: EventTarget, { onMove, onGone }: PenHover): () => void {
  let last: PointerEvent | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    clearTimeout(timer);
    const was = last;
    last = null;
    if (was) onGone(was);
  };
  const move = (event: Event) => {
    const pointer = event as PointerEvent;
    if (pointer.pointerType !== 'pen' || pointer.buttons !== 0) return;
    last = pointer;
    clearTimeout(timer);
    timer = setTimeout(end, goneAfter);
    onMove(pointer);
  };
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerleave', end);
  element.addEventListener('pointerdown', end, true);
  return () => {
    end();
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerleave', end);
    element.removeEventListener('pointerdown', end, true);
  };
}

/** Ends the hover look and tooltip of whatever a pen was over when it was taken away from an Android screen, or they would stay. */
export function endHoverWhenPenLeaves(page: Document = document) {
  if (!/Android/.test(navigator.userAgent)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (event: PointerEvent) => {
    clearTimeout(timer);
    if (event.pointerType !== 'pen' || event.buttons !== 0) return;
    // The components take a pointer over something else to mean it left them.
    timer = setTimeout(() => page.documentElement.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'pen' })), goneAfter);
  };
  for (const type of ['pointermove', 'pointerdown', 'pointerup'] as const) page.addEventListener(type, wait, true);
}
