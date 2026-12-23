// Draws an equation's LaTeX as HTML. The source may come from another device or a paste, so commands that add links,
// attributes or images are refused, and nothing drawn can be larger than a set size.
import katex from 'katex';

/** Null when the source isn't a valid equation. */
export function renderEquation(latex: string, block: boolean): string | null {
  try {
    // strict warnings would put the equation's text in the console.
    return katex.renderToString(latex, { displayMode: block, throwOnError: true, trust: false, strict: 'ignore', maxSize: 50 });
  } catch {
    return null;
  }
}
