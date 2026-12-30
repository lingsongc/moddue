// The annotation toolbar floating over a PDF's pages: the tools with the chosen one's options, or, while an
// annotation is selected, what can be changed about it. One Tab stop, with arrow keys between its controls.
import { ArrowUTurnLeft, ArrowUTurnRight, ChevronDown, Eraser, HandPointer, Pen, Bin } from '@keyline-icons/react';
import { Fragment, useState } from 'react';
import { ChoiceMenu } from '../../../components/ChoiceMenu/ChoiceMenu';
import { CompactToolbar, Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import { annotationNames } from '../annotationNames';
import { colours, lineWidths, textSizes, type SharedStyle } from '../annotationStyles';
import type { AnnotationKind } from '../domain/annotation';
import type { ToolKind } from '../engine/annotationTools';
import { AnnotationIcon } from './AnnotationIcon';
import styles from './PdfViewer.module.css';

/** What the colour, line width and text size controls show and change: the chosen tool, or the selected annotations. */
export type StyleTarget = SharedStyle & {
  setColour(value: string): void; setTextSize(size: number): void; setWidth(width: number): void;
};

type PdfToolbarProps = {
  tool: ToolKind | null;
  onTool(kind: ToolKind | null): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  style: StyleTarget | null;
  /** Whether one finger draws or scrolls, while a drawing tool is chosen on a touch screen. */
  fingers: { draw: boolean; setDraw(draw: boolean): void } | null;
  /** What is selected, if anything; onEdit where it has text to edit. */
  selection: { onEdit: (() => void) | null; onDelete(): void } | null;
  /** Whether the tools don't fit in one row. */
  isCompact: boolean;
};

const groups: ToolKind[][] = [['highlight', 'underline', 'strikethrough'], ['pen', 'highlighter', 'eraser'], ['comment', 'textBox']];
// Where space is short, each of these has one place in the main row: its chosen tool, or else its first.
const compactGroups: ToolKind[][] = [['highlight', 'underline', 'strikethrough'], ['pen', 'highlighter'], ['eraser'], ['comment', 'textBox']];
const toolNames: Record<ToolKind, string> = { ...annotationNames, pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser' };

export function PdfToolbar({ tool, onTool, canUndo, canRedo, onUndo, onRedo, style, fingers, selection, isCompact }: PdfToolbarProps) {
  const [showsMore, setShowsMore] = useState(false);
  const undo = <ToolbarButton label="Undo" icon={<ArrowUTurnLeft />} isDisabled={!canUndo} preventFocusOnPress onPress={onUndo} />;
  const redo = <ToolbarButton label="Redo" icon={<ArrowUTurnRight />} isDisabled={!canRedo} preventFocusOnPress onPress={onRedo} />;
  const toggle = (kind: ToolKind) => <ToolbarToggle key={kind} label={toolNames[kind]} icon={kind === 'eraser' ? <Eraser /> : <AnnotationIcon kind={kind} />}
    isSelected={tool === kind} onPress={() => onTool(tool === kind ? null : kind)} />;
  const drawWithFinger = fingers && <ToolbarToggle label="Draw with finger" icon={<HandPointer />} isSelected={fingers.draw} onPress={() => fingers.setDraw(!fingers.draw)} />;
  const sizes = style && <><WidthMenu {...style} /><TextSizeMenu {...style} /></>;

  if (selection) return <Toolbar label="Selected annotation">
    {undo}
    {redo}
    <ToolbarSeparator />
    {selection.onEdit && <ToolbarButton label="Edit text" icon={<Pen />} onPress={selection.onEdit} />}
    {style && <ColourMenu {...style} />}
    {sizes}
    <ToolbarButton label="Delete" icon={<Bin />} onPress={selection.onDelete} />
  </Toolbar>;
  // With the rest open the main row keeps its first tools, so nothing moves as one is chosen.
  if (isCompact) return <CompactToolbar label="Annotate" moreLabel="More tools" showsMore={showsMore} onShowsMore={setShowsMore} more={<>
    {compactGroups.flatMap(([, ...others]) => others).map(toggle)}
    {redo}
    {sizes}
    {drawWithFinger}
  </>}>
    {compactGroups.map(kinds => toggle((!showsMore && kinds.find(kind => kind === tool)) || kinds[0]))}
    <ToolbarSeparator />
    {style ? <ColourMenu {...style} /> : <ToolbarButton label="Colour" icon={<Swatch value="transparent" />} isDisabled />}
    {undo}
  </CompactToolbar>;
  return <Toolbar label="Annotate">
    {undo}
    {redo}
    {groups.map((kinds, index) => <Fragment key={index}><ToolbarSeparator />{kinds.map(toggle)}</Fragment>)}
    {(style || fingers) && <ToolbarSeparator />}
    {style && <ColourMenu {...style} />}
    {sizes}
    {drawWithFinger}
  </Toolbar>;
}

function ColourMenu({ kind, colour, setColour }: StyleTarget) {
  if (colour === null) return null;
  const current = colours[kind].find(({ value }) => value === colour);
  return <ChoiceMenu label="Colour" placement="top" value={colour} onChoose={setColour}
    choices={colours[kind].map(({ name, value }) => ({ value, label: name, icon: <Swatch value={value} /> }))}>
    <ToolbarButton label={`Colour, ${current?.name ?? (colour === 'mixed' ? 'mixed' : 'custom')}`} icon={<Swatch value={colour === 'mixed' ? 'transparent' : colour} />} />
  </ChoiceMenu>;
}

function WidthMenu({ kind, width: current, setWidth }: StyleTarget) {
  if (current === null) return null;
  const widths = kind === 'pen' || kind === 'highlighter' ? lineWidths[kind] : [];
  return <ChoiceMenu label="Line width" placement="top" value={current} onChoose={setWidth}
    choices={widths.map(({ name, value }) => ({ value, label: name, icon: <LineSample width={value} kind={kind} /> }))}>
    <ToolbarButton label={`Line width, ${widths.find(({ value }) => value === current)?.name.toLowerCase() ?? (current === 'mixed' ? 'mixed' : 'custom')}`}
      icon={<LineSample width={current === 'mixed' ? widths[1].value : current} kind={kind} />} />
  </ChoiceMenu>;
}

function TextSizeMenu({ textSize, setTextSize }: StyleTarget) {
  if (textSize === null) return null;
  return <ChoiceMenu label="Text size" placement="top" value={textSize} onChoose={setTextSize} choices={textSizes.map(value => ({ value, label: String(value) }))}>
    <ToolbarButton label={`Text size, ${textSize}`} className={styles.size}>{textSize === 'mixed' ? '–' : textSize}<ChevronDown size={20} aria-hidden="true" /></ToolbarButton>
  </ChoiceMenu>;
}

/** Highlighter lines are much wider than pen lines, so they are drawn smaller to fit. */
const LineSample = ({ width, kind }: { width: number; kind: AnnotationKind }) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
  <path d="M4 10h12" stroke="currentColor" strokeWidth={kind === 'highlighter' ? width / 2 : width * 1.5} strokeLinecap="round" />
</svg>;

const Swatch = ({ value }: { value: string }) => <span className={styles.swatch} style={{ background: value }} />;
