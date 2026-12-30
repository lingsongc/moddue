// Draws an equation's LaTeX as HTML. The source may come from another device or a paste, so commands that add links,
// attributes or images are refused, and nothing drawn can be larger than a set size.
import katex from 'katex';

// Commands MathLive would turn into links, classes, styles or data on the page, or use to define others.
const refused = /\\(?:href|url|html[a-zA-Z]*|class|cssId|style|includegraphics|mathtip|texttip|def|gdef|edef|xdef|newcommand|renewcommand|providecommand|let)(?![a-zA-Z])/;

/** Whether the source, which may come from another device, can be opened in the math field. */
export function fieldCanRead(latex: string, block: boolean): boolean {
  return !refused.test(latex) && renderEquation(latex, block) !== null;
}

// What the math field writes that KaTeX doesn't know: a slot left empty, and a few symbols typed as shortcuts.
const fieldCommands = {
  '\\placeholder': '{\\square}{#1}',
  '\\doubleprime': '{\\prime\\prime}',
  '\\slash': '/',
  '\\Colon': '\\dblcolon',
  '\\twoheadrightarrowtail': '\\twoheadrightarrow',
  '\\questeq': '\\stackrel{?}{=}',
};

/** Null when the source isn't a valid equation. */
export function renderEquation(latex: string, block: boolean): string | null {
  try {
    // strict warnings would put the equation's text in the console.
    return katex.renderToString(latex, { displayMode: block, throwOnError: true, trust: false, strict: 'ignore', maxSize: 50,
      // A new object each time, as \gdef writes into it.
      macros: { ...fieldCommands } });
  } catch {
    return null;
  }
}
