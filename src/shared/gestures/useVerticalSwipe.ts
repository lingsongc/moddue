// Vertical swipes anywhere in an area, including ones that start on a button, without pressing what is under the finger.
import type { RefObject } from 'react';
import { useDrag } from '@use-gesture/react';
import { swipeOutcome, type SwipeDirection } from './verticalSwipe';

type VerticalSwipeOptions = {
  enabled: boolean;
  /** Asked once per swipe, with the element it started on. */
  canSwipe(direction: SwipeDirection, target: Element): boolean;
  /** Distance moved so far, negative when moving up. */
  onMove(distance: number): void;
  onEnd(direction: SwipeDirection | null): void;
};

// How far a finger can drift, in pixels, and still tap.
const tapMovement = 10;

export function useVerticalSwipe(area: RefObject<HTMLElement | null>, { enabled, canSwipe, onMove, onEnd }: VerticalSwipeOptions): void {
  useDrag(({ event, first, last, tap, xy, initial, movement: [, distance], velocity: [, speed], direction: [, heading], memo: swiping }) => {
    if (tap) return undefined;
    const { pointerId, type, target } = event as PointerEvent;
    if (first) {
      // Taking the pointer makes React Aria cancel the press it started, so a swipe never opens what it began on.
      area.current?.setPointerCapture(pointerId);
      return canSwipe(xy[1] < initial[1] ? 'up' : 'down', target as Element);
    }
    if (swiping && last) onEnd(swipeOutcome({ distance, velocity: speed * heading, cancelled: type === 'pointercancel' }));
    else if (swiping) onMove(distance);
    return swiping;
  }, {
    target: area,
    enabled,
    axis: 'y',
    axisThreshold: { touch: tapMovement, pen: tapMovement, mouse: tapMovement },
    filterTaps: true,
    tapsThreshold: tapMovement,
    // Sees touches before React Aria's buttons, which stop them.
    eventOptions: { capture: true },
    pointer: { capture: false, keys: false },
  });
}
