// MathLive, loaded the first time an equation is edited and set up to use only what Moddue ships: the KaTeX fonts already
// loaded, no sounds, and no links opened from an equation.
import { MathfieldElement, validateLatex } from 'mathlive';

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
MathfieldElement.openUrl = () => {};

export { MathfieldElement, validateLatex };
