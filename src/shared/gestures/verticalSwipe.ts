// Decides whether a finished vertical swipe counts: far enough, or a quick flick, unless it ends moving back.
export type SwipeDirection = 'up' | 'down';

// Pixels, and pixels per millisecond.
const swipeDistance = 56;
const flickDistance = 16;
const flickVelocity = 0.5;

// Distance and velocity are negative when moving up.
export function swipeOutcome({ distance, velocity, cancelled }: { distance: number; velocity: number; cancelled: boolean }): SwipeDirection | null {
  const flicked = Math.abs(velocity) >= flickVelocity;
  if (cancelled || (flicked && velocity * distance < 0)) return null;
  if (Math.abs(distance) < (flicked ? flickDistance : swipeDistance)) return null;
  return distance < 0 ? 'up' : 'down';
}
