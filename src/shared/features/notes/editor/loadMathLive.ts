// Loads MathLive once, on first use, and hands it to whatever draws a field afterwards.
import type * as MathLive from './mathLive';

let loaded: typeof MathLive | null = null;

export async function loadMathLive(): Promise<typeof MathLive> {
  return loaded ??= await import('./mathLive');
}

/** For a field, which is only drawn once loading has finished. */
export function mathLive(): typeof MathLive {
  if (!loaded) throw new Error('MathLive isn’t loaded.');
  return loaded;
}
