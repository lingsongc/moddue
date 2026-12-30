// Keeps a picture's proportions as a corner is dragged. The library has no setting for it, so its own resize is given a pointer that
// stays on the picture's diagonal. The sides have no handles, so a drag that starts on one moves the picture.
import type { PageRef } from '@embedpdf/engine';
import type { AnnotationCapability } from '@embedpdf/react/annotation';
import type { InteractionCapability } from '@embedpdf/react/interaction';
import type { StageCapability, VisiblePage } from '@embedpdf/react/stage';
import { alongDiagonal, cornerNear, standing, type Box, type Point } from '../pictureFrame';

type Turn = 0 | 90 | 180 | 270;
type Sample = { page?: { ref: PageRef; point: Point; scale?: number; rotation?: Turn; zoom?: number }; modifiers: { shift: boolean }; pointerType?: string; clickCount?: number;
  project?(page: PageRef): Point | null };
type View = [scale?: number, rotation?: Turn, zoom?: number, touch?: boolean];
/** What the library offers its own plugins. */
type HostAnnotation = AnnotationCapability & {
  getHitKind(page: PageRef, point: Point, ...view: View): string;
  editPointer(phase: 'down' | 'move' | 'up', page: PageRef, point: Point, shift: boolean, ...view: View): void;
};
type HostInteraction = InteractionCapability & {
  registerHandler(handler: { id: string; priority: number; enabledFor(tool: { enables: ReadonlySet<string> }): boolean; onPointerDown(sample: Sample): boolean;
    onPointerMove(sample: Sample): void; onPointerUp(sample: Sample): void; onPointerCancel(): void }): () => void;
};

/** The page's size in its own units, before it is turned. */
export const sizeOf = ({ transform }: VisiblePage) => ({ width: transform.contentWidth / transform.viewScale, height: transform.contentHeight / transform.viewScale });

/** Just before the library's own editing, which has 100. */
const priority = 101;

export function keepPictureProportions(annotation: AnnotationCapability, interaction: InteractionCapability, stage: StageCapability): () => void {
  const editor = annotation as HostAnnotation;
  let drag: { page: PageRef; start: Point; last: Point; view: View; to(point: Point): Point } | null = null;
  const send = (phase: 'move' | 'up', point: Point) => editor.editPointer(phase, drag!.page, drag!.to(point), false, ...drag!.view);
  const pointOn = ({ project, page }: Sample) => project?.(drag!.page) ?? (page?.ref.objectNumber === drag!.page.objectNumber ? page.point : null);

  return (interaction as HostInteraction).registerHandler({
    id: 'picture-proportions',
    priority,
    enabledFor: tool => tool.enables.has('annotation-edit'),
    onPointerDown({ page, pointerType }) {
      const [picture, ...others] = annotation.selection.getSelected();
      if (!page || picture?.subtype !== 'stamp' || others.length > 0 || picture.page.objectNumber !== page.ref.objectNumber) return false;
      const view: View = [page.scale, page.rotation, page.zoom, pointerType === 'touch'], start = page.point;
      const seen = stage.listVisiblePages().find(({ ref }) => ref.objectNumber === page.ref.objectNumber);
      if (!seen || editor.getHitKind(page.ref, start, ...view) !== 'handle') return false;
      const size = sizeOf(seen);
      const frame = standing(picture.box ?? picture.rect as Box, picture.rotation ?? 0), corner = cornerNear(frame, start);
      if (corner) {
        drag = { page: page.ref, start, last: start, view, to(point) {
          const goal = alongDiagonal(frame, corner, { x: corner.x + point.x - start.x, y: corner.y + point.y - start.y }, size);
          return { x: start.x + goal.x - corner.x, y: start.y + goal.y - corner.y };
        } };
        editor.editPointer('down', page.ref, start, false, ...view);
        return true;
      }
      const middle = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
      drag = { page: page.ref, start, last: start, view, to: point => ({ x: middle.x + point.x - start.x, y: middle.y + point.y - start.y }) };
      editor.editPointer('down', page.ref, middle, false, ...view);
      return true;
    },
    onPointerMove(sample) {
      const point = drag && pointOn(sample);
      if (!drag || !point) return;
      drag.last = point;
      send('move', point);
    },
    onPointerUp(sample) {
      if (!drag) return;
      send('up', pointOn(sample) ?? drag.last);
      drag = null;
    },
    onPointerCancel() {
      if (!drag) return;
      send('move', drag.start);
      send('up', drag.start);
      drag = null;
    },
  });
}
