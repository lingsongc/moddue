// The math toolbar's tools in their groups. `face` is the LaTeX drawn on the button; `template` is what MathLive inserts,
// where `#0` is the selection or first slot and `#?` an empty one.
export type MathTool = { label: string; face: string; template: string };
export type MathToolGroup = { id: string; label: string; face: string; tools: readonly MathTool[] };

const tool = (label: string, face: string, template: string): MathTool => ({ label, face, template });
const symbol = (label: string, command: string) => tool(label, command, command);
const greek = (label: string) => symbol(label, `\\${label.toLowerCase()}`);

export const mathToolGroups: readonly MathToolGroup[] = [
  { id: 'basic', label: 'Basic', face: '\\pm', tools: [
    tool('Fraction', '\\frac{a}{b}', '\\frac{#0}{#?}'),
    tool('Power', 'x^{n}', '#0^{#?}'),
    tool('Subscript', 'x_{n}', '#0_{#?}'),
    tool('Square root', '\\sqrt{x}', '\\sqrt{#0}'),
    tool('Nth root', '\\sqrt[n]{x}', '\\sqrt[#?]{#0}'),
    tool('Brackets', '(x)', '\\left(#0\\right)'),
    tool('Absolute value', '|x|', '\\left|#0\\right|'),
    symbol('Plus or minus', '\\pm'),
    symbol('Times', '\\times'),
    symbol('Divide', '\\div'),
    symbol('Equals', '='),
    symbol('Not equal', '\\ne'),
    symbol('Approximately equal', '\\approx'),
    symbol('Less than', '<'),
    symbol('Greater than', '>'),
    symbol('Less than or equal', '\\le'),
    symbol('Greater than or equal', '\\ge'),
    symbol('Infinity', '\\infty'),
    tool('Degree', 'x^{\\circ}', '^{\\circ}'),
    tool('Times ten to the power', '\\times 10^{n}', '\\times 10^{#?}'),
  ] },
  { id: 'functions', label: 'Functions and calculus', face: '\\int', tools: [
    tool('Logarithm', '\\log', '\\log(#0)'),
    tool('Natural log', '\\ln', '\\ln(#0)'),
    tool('Log base', '\\log_{a}', '\\log_{#?}(#0)'),
    tool('Function', 'f(x)', 'f(#0)'),
    tool('Inverse', 'f^{-1}', '#0^{-1}'),
    tool('Binomial coefficient', '\\binom{n}{r}', '\\binom{#0}{#?}'),
    tool('Factorial', 'n!', '#0!'),
    tool('Sum', '\\sum', '\\sum_{#?}^{#?}#0'),
    tool('Derivative', '\\frac{dy}{dx}', '\\frac{dy}{dx}'),
    tool('Second derivative', '\\frac{d^{2}y}{dx^{2}}', '\\frac{d^{2}y}{dx^{2}}'),
    tool('Integral', '\\int', '\\int #0\\,dx'),
    tool('Definite integral', '\\int_{a}^{b}', '\\int_{#?}^{#?}#0\\,dx'),
    tool('Limit', '\\lim', '\\lim_{#?\\to #?}#0'),
  ] },
  { id: 'trig', label: 'Trig and geometry', face: '\\triangle', tools: [
    tool('Sine', '\\sin', '\\sin(#0)'),
    tool('Cosine', '\\cos', '\\cos(#0)'),
    tool('Tangent', '\\tan', '\\tan(#0)'),
    symbol('Pi', '\\pi'),
    symbol('Theta', '\\theta'),
    symbol('Angle', '\\angle'),
    symbol('Parallel', '\\parallel'),
    symbol('Perpendicular', '\\perp'),
    symbol('Triangle', '\\triangle'),
  ] },
  { id: 'greek', label: 'Greek and vectors', face: '\\Omega', tools: [
    greek('Alpha'), greek('Beta'), greek('Gamma'), greek('Delta'), symbol('Capital delta', '\\Delta'), greek('Lambda'), greek('Mu'),
    greek('Rho'), greek('Sigma'), greek('Omega'), symbol('Capital omega', '\\Omega'),
    tool('Vector', '\\vec{v}', '\\vec{#0}'),
  ] },
];
