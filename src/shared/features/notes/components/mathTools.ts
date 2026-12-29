// The math toolbar's tools in their groups, each split into sets of related tools. `face` is the LaTeX drawn on the button,
// with a box where something is still to be typed, unless a function's name says enough; `template` is what MathLive inserts, where `#0` is the selection or
// first slot, `#@` the selection or what is before the cursor, and `#?` an empty slot.
export type MathTool = { label: string; face: string; template: string };
export type MathToolGroup = { id: string; label: string; sets: readonly (readonly MathTool[])[] };

const slot = '\\square';
const tool = (label: string, face: string, template: string): MathTool => ({ label, face, template });
const symbol = (label: string, command: string) => tool(label, command, command);
const greek = (label: string) => symbol(label, `\\${label.toLowerCase()}`);

export const mathToolGroups: readonly MathToolGroup[] = [
  { id: 'basic', label: 'Basic', sets: [
    [
      tool('Fraction', `\\frac{${slot}}{${slot}}`, '\\frac{#0}{#?}'),
      tool('Power', `${slot}^{${slot}}`, '#@^{#?}'),
      tool('Subscript', `${slot}_{${slot}}`, '#@_{#?}'),
      tool('Square root', `\\sqrt{${slot}}`, '\\sqrt{#0}'),
      tool('Nth root', `\\sqrt[${slot}]{${slot}}`, '\\sqrt[#?]{#0}'),
      tool('Brackets', `(${slot})`, '\\left(#0\\right)'),
      tool('Absolute value', `|${slot}|`, '\\left|#0\\right|'),
    ],
    [symbol('Plus or minus', '\\pm'), symbol('Times', '\\times'), symbol('Divide', '\\div'),
      tool('Times ten to the power', `10^{${slot}}`, '\\times 10^{#?}')],
    [
      symbol('Equals', '='),
      symbol('Not equal', '\\ne'),
      symbol('Approximately equal', '\\approx'),
      symbol('Less than', '<'),
      symbol('Greater than', '>'),
      symbol('Less than or equal', '\\le'),
      symbol('Greater than or equal', '\\ge'),
    ],
  ] },
  { id: 'functions', label: 'Functions and calculus', sets: [
    [
      tool('Logarithm', '\\log', '\\log(#0)'),
      tool('Natural log', '\\ln', '\\ln(#0)'),
      tool('Log base', `\\log_{${slot}}`, '\\log_{#?}(#0)'),
      tool('Function', 'f(x)', 'f(#0)'),
      tool('Inverse', `${slot}^{-1}`, '#@^{-1}'),
    ],
    [
      tool('Binomial coefficient', `\\binom{${slot}}{${slot}}`, '\\binom{#0}{#?}'),
      tool('Factorial', `${slot}!`, '#@!'),
      tool('Sum', `\\sum_{${slot}}^{${slot}}`, '\\sum_{#?}^{#?}#0'),
    ],
    [
      tool('Derivative', '\\frac{dy}{dx}', '\\frac{dy}{dx}'),
      tool('Second derivative', '\\frac{d^{2}y}{dx^{2}}', '\\frac{d^{2}y}{dx^{2}}'),
      tool('Integral', `\\int ${slot}`, '\\int #0\\,dx'),
      tool('Definite integral', `\\int_{${slot}}^{${slot}}`, '\\int_{#?}^{#?}#0\\,dx'),
      tool('Limit', '\\lim', '\\lim_{#?\\to #?}#0'),
      symbol('Infinity', '\\infty'),
    ],
  ] },
  { id: 'trig', label: 'Trig and geometry', sets: [
    [
      tool('Sine', '\\sin', '\\sin(#0)'),
      tool('Cosine', '\\cos', '\\cos(#0)'),
      tool('Tangent', '\\tan', '\\tan(#0)'),
    ],
    [symbol('Pi', '\\pi'), symbol('Theta', '\\theta'), tool('Degree', `${slot}^{\\circ}`, '^{\\circ}')],
    [symbol('Angle', '\\angle'), symbol('Parallel', '\\parallel'), symbol('Perpendicular', '\\perp'), symbol('Triangle', '\\triangle')],
  ] },
  { id: 'greek', label: 'Greek and vectors', sets: [
    [greek('Alpha'), greek('Beta'), greek('Gamma'), greek('Delta'), greek('Lambda'), greek('Mu'), greek('Rho'), greek('Sigma'), greek('Omega')],
    [symbol('Capital delta', '\\Delta'), symbol('Capital omega', '\\Omega')],
    [tool('Vector', `\\vec{${slot}}`, '\\vec{#0}')],
  ] },
];
