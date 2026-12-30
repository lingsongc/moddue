// The colours and text sizes offered for each kind of annotation, and the ones last chosen, remembered on this device. The page is
// white in both themes, so these are fixed values rather than theme tokens.
import { devicePreference } from '../../shell/devicePreferences';
import type { AnnotationKind } from './domain/annotation';

/** The annotations the toolbar makes. */
export type MarkKind = Extract<AnnotationKind, 'highlight' | 'underline' | 'strikethrough' | 'comment' | 'textBox'>;
export type AnnotationColour = { name: string; value: string };

const fills = [
  { name: 'Yellow', value: '#ffd54a' }, { name: 'Green', value: '#a5e887' }, { name: 'Blue', value: '#9ad0ff' },
  { name: 'Pink', value: '#ffb0d0' }, { name: 'Orange', value: '#ffc080' },
] as const;
const inks = [
  { name: 'Red', value: '#c62828' }, { name: 'Blue', value: '#1d4ed8' }, { name: 'Green', value: '#15803d' },
  { name: 'Purple', value: '#7e22ce' }, { name: 'Black', value: '#18181a' },
] as const;
const textInks = [inks[4], inks[0], inks[1], inks[2], inks[3]] as const;

export const colours: Record<MarkKind, readonly AnnotationColour[]> = { highlight: fills, underline: inks, strikethrough: inks, comment: fills, textBox: textInks };
export const textSizes = [10, 12, 14, 18, 24, 32] as const;

const chosen = {
  highlight: devicePreference('moddue-pdf-highlight-colour', values(fills)),
  underline: devicePreference('moddue-pdf-underline-colour', values(inks)),
  strikethrough: devicePreference('moddue-pdf-strikethrough-colour', values(inks)),
  comment: devicePreference('moddue-pdf-comment-colour', values(fills)),
  textBox: devicePreference('moddue-pdf-text-colour', values(textInks)),
};
const chosenSize = devicePreference<string>('moddue-pdf-text-size', ['14', '10', '12', '18', '24', '32']);

export function useMarkStyles() {
  return {
    colours: { highlight: chosen.highlight.use(), underline: chosen.underline.use(), strikethrough: chosen.strikethrough.use(),
      comment: chosen.comment.use(), textBox: chosen.textBox.use() } satisfies Record<MarkKind, string>,
    textSize: Number(chosenSize.use()),
    setColour: (kind: MarkKind, value: string) => chosen[kind].set(value),
    setTextSize: (size: number) => chosenSize.set(String(size)),
  };
}
export type MarkStyles = ReturnType<typeof useMarkStyles>;

function values(palette: readonly [AnnotationColour, ...AnnotationColour[]]): [string, ...string[]] {
  return palette.map(({ value }) => value) as [string, ...string[]];
}
