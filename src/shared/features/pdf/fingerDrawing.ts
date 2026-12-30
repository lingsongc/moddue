// Whether one finger draws or scrolls while a drawing tool is chosen, remembered on this device, and which touches a pen rules out.
import { devicePreference } from '../../shell/devicePreferences';

/** auto: fingers draw, because no pen has been used on this device yet. */
export type FingerDrawing = 'auto' | 'on' | 'off';

export const fingerDrawing = devicePreference<FingerDrawing>('moddue-pdf-finger-drawing', ['auto', 'on', 'off']);
export const doFingersDraw = (choice: FingerDrawing) => choice !== 'off';
export const afterPenUse = (choice: FingerDrawing): FingerDrawing => choice === 'auto' ? 'off' : choice;

type Contact = { id: number; type: string };
const palmRest = 400;

/** Keeps a resting hand from drawing or scrolling: a pen press cancels touches already down, and new ones are ignored while the pen
 *  writes and a moment after. An ignored touch stays ignored until it lifts. */
export function createTouchGuard(now: () => number) {
  const touches = new Set<number>(), ignored = new Set<number>();
  let pen: number | null = null, liftedAt = -Infinity;
  return {
    down({ id, type }: Contact): { ignore: boolean; cancel: number[] } {
      if (type === 'pen') {
        pen = id;
        const cancel = [...touches];
        cancel.forEach(touch => ignored.add(touch));
        touches.clear();
        return { ignore: false, cancel };
      }
      if (type !== 'touch') return { ignore: false, cancel: [] };
      const ignore = pen !== null || now() - liftedAt < palmRest;
      (ignore ? ignored : touches).add(id);
      return { ignore, cancel: [] };
    },
    move: ({ id }: Contact) => ({ ignore: ignored.has(id) }),
    /** Also for a contact the browser cancels. */
    up({ id }: Contact) {
      if (id === pen) { pen = null; liftedAt = now(); }
      touches.delete(id);
      return { ignore: ignored.delete(id) };
    },
  };
}
