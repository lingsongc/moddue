// Where a picture goes on a page, and how its corners are dragged so it keeps its proportions. All in the page's own units.
export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
type Size = { width: number; height: number };

/** One image pixel, as browsers and word processors take it: 96 to an inch. */
const pixel = 0.75;
/** The shortest a side can be made, so a picture can still be found and pressed. */
const minSide = 12;

/** The upright box that a box turned by quarter turns covers on the page, and the other way round. */
export function standing({ x, y, width, height }: Box, turn: number): Box {
  return turn % 180 === 0 ? { x, y, width, height } : { x: x + (width - height) / 2, y: y + (height - width) / 2, width: height, height: width };
}

/** The box of a new picture: its natural size, but at most half as wide as the page is seen, and all of it on the page. */
export function newPictureBox(image: Size, middle: Point, page: Size, turn: number): Box {
  const seen = turn % 180 === 0 ? page : { width: page.height, height: page.width };
  const scale = Math.min(pixel, seen.width / 2 / image.width, seen.height / image.height);
  const width = image.width * scale, height = image.height * scale;
  const covered = standing({ x: middle.x - width / 2, y: middle.y - height / 2, width, height }, turn);
  const within = (start: number, length: number, room: number) => Math.max(0, Math.min(start, room - length));
  return standing({ ...covered, x: within(covered.x, covered.width, page.width), y: within(covered.y, covered.height, page.height) }, turn);
}

/** The corner a press on a handle is for; null when it is nearer the middle of a side, which has none. */
export function cornerNear({ x, y, width, height }: Box, point: Point): Point | null {
  const near = ([left, top]: readonly [number, number]) => ({ at: { x: x + width * left, y: y + height * top },
    distance: Math.hypot(x + width * left - point.x, y + height * top - point.y), isCorner: left !== 0.5 && top !== 0.5 });
  const [nearest] = ([[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]] as const).map(near).sort((a, b) => a.distance - b.distance);
  return nearest.isCorner ? nearest.at : null;
}

/** Where a dragged corner goes: along the line from the opposite corner, and not off the page. */
export function alongDiagonal(frame: Box, corner: Point, to: Point, page: Size): Point {
  const fixed = { x: 2 * frame.x + frame.width - corner.x, y: 2 * frame.y + frame.height - corner.y };
  const dx = corner.x - fixed.x, dy = corner.y - fixed.y;
  const room = (from: number, step: number, end: number) => ((step > 0 ? end : 0) - from) / step;
  const most = Math.min(room(fixed.x, dx, page.width), room(fixed.y, dy, page.height));
  const least = Math.min(1, minSide / Math.min(frame.width, frame.height));
  const scale = Math.max(least, Math.min(most, ((to.x - fixed.x) * dx + (to.y - fixed.y) * dy) / (dx * dx + dy * dy)));
  return { x: fixed.x + dx * scale, y: fixed.y + dy * scale };
}
