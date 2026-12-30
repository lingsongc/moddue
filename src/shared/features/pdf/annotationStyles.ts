// The colours, line widths and text sizes offered for each kind of annotation, and the ones last chosen, remembered on this device. The page is
// white in both themes, so these are fixed values rather than theme tokens.
import { devicePreference } from '../../shell/devicePreferences';
import { shapeKinds, type AnnotationKind } from './domain/annotation';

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

/** The same for every kind of shape. */
const forShapes = <Value>(value: Value) => Object.fromEntries(shapeKinds.map(kind => [kind, value])) as Record<typeof shapeKinds[number], Value>;

/** A picture has none. */
export const colours: Record<AnnotationKind, readonly AnnotationColour[]> = { highlight: fills, underline: inks, strikethrough: inks,
  pen: textInks, highlighter: fills, comment: fills, textBox: textInks, ...forShapes(inks), picture: [] };
export const textSizes = [10, 12, 14, 18, 24, 32] as const;
export type ColouredKind = Exclude<AnnotationKind, 'picture'>;
export type LineWidth = { name: string; value: number };
const thinLines = [{ name: 'Thin', value: 1 }, { name: 'Medium', value: 2 }, { name: 'Thick', value: 4 }];
/** In PDF points; none for a kind that isn't drawn with a line. */
export const lineWidths: Partial<Record<AnnotationKind, readonly LineWidth[]>> = {
  pen: thinLines, ...forShapes(thinLines),
  highlighter: [{ name: 'Thin', value: 8 }, { name: 'Medium', value: 14 }, { name: 'Thick', value: 22 }],
};

/** How a mark looks, for the toolbar. 'mixed' where the marks it stands for differ, null where they don't all have it. */
export type MarkStyle = { kind: AnnotationKind; colour: string; textSize: number | null; width: number | null };
export type SharedStyle = { kind: AnnotationKind; colour: string | null; textSize: number | 'mixed' | null; width: number | 'mixed' | null };

/** What can be changed about several marks at once: each choice only where all of them are offered the same ones. */
export function sharedStyle(marks: readonly MarkStyle[]): SharedStyle | null {
  if (marks.length === 0) return null;
  const [{ kind }] = marks;
  const palette = new Set(colours[kind].map(({ value }) => value));
  const same = <Value extends string | number | null>(values: Value[]): Value | 'mixed' => values.every(value => value === values[0]) ? values[0] : 'mixed';
  const isOneKind = marks.every(mark => mark.kind === kind), hasSameWidths = marks.every(mark => lineWidths[mark.kind] === lineWidths[kind]);
  const style = { kind, colour: marks.every(mark => colours[mark.kind].length > 0 && colours[mark.kind].every(({ value }) => palette.has(value))) ? same(marks.map(({ colour }) => colour)) : null,
    textSize: isOneKind ? same(marks.map(({ textSize }) => textSize)) : null, width: hasSameWidths ? same(marks.map(({ width }) => width)) : null };
  return style.colour === null && style.textSize === null && style.width === null ? null : style;
}

const chosen = {
  highlight: devicePreference('moddue-pdf-highlight-colour', values(fills)),
  underline: devicePreference('moddue-pdf-underline-colour', values(inks)),
  strikethrough: devicePreference('moddue-pdf-strikethrough-colour', values(inks)),
  pen: devicePreference('moddue-pdf-pen-colour', values(textInks)),
  highlighter: devicePreference('moddue-pdf-highlighter-colour', values(fills)),
  comment: devicePreference('moddue-pdf-comment-colour', values(fills)),
  textBox: devicePreference('moddue-pdf-text-colour', values(textInks)),
  ...forShapes(devicePreference('moddue-pdf-shape-colour', values(inks))),
};
const chosenWidth = {
  pen: devicePreference<string>('moddue-pdf-pen-width', ['2', '1', '4']),
  highlighter: devicePreference<string>('moddue-pdf-highlighter-width', ['14', '8', '22']),
  shape: devicePreference<string>('moddue-pdf-shape-width', ['2', '1', '4']),
};
const chosenSize = devicePreference<string>('moddue-pdf-text-size', ['14', '10', '12', '18', '24', '32']);

export function useMarkStyles() {
  return {
    colours: { highlight: chosen.highlight.use(), underline: chosen.underline.use(), strikethrough: chosen.strikethrough.use(),
      pen: chosen.pen.use(), highlighter: chosen.highlighter.use(), comment: chosen.comment.use(), textBox: chosen.textBox.use(),
      ...forShapes(chosen.rectangle.use()) } satisfies Record<ColouredKind, string>,
    widths: { pen: Number(chosenWidth.pen.use()), highlighter: Number(chosenWidth.highlighter.use()), ...forShapes(Number(chosenWidth.shape.use())) },
    textSize: Number(chosenSize.use()),
    setColour: (kind: ColouredKind, value: string) => chosen[kind].set(value),
    setWidth: (kind: AnnotationKind, width: number) => chosenWidth[kind === 'pen' || kind === 'highlighter' ? kind : 'shape'].set(String(width)),
    setTextSize: (size: number) => chosenSize.set(String(size)),
  };
}
export type MarkStyles = ReturnType<typeof useMarkStyles>;

function values(palette: readonly [AnnotationColour, ...AnnotationColour[]]): [string, ...string[]] {
  return palette.map(({ value }) => value) as [string, ...string[]];
}
