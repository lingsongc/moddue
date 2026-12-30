// The annotation toolbar floating over a PDF's pages: the tools with the chosen one's options, or, while an
// annotation is selected, what can be changed about it. One Tab stop, with arrow keys between its controls.
import { ArrowUTurnLeft, ArrowUTurnRight, Bin, ChevronDown, Eraser, HandPointer, Image, MessageSquareLines, MessageSquarePlus, Pen, Shapes } from '@keyline-icons/react';
import { Fragment, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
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
  /** What is selected, if anything; onEdit where it has text to edit, and note where it can have a note. */
  selection: { onEdit: (() => void) | null; note: { exists: boolean; onOpen(): void } | null; onDelete(): void } | null;
  pictures: {
    onChoose(files: readonly File[]): void;
    /** In the Android app: adds the picture copied in another app. */
    onPaste: (() => void) | null;
  };
  /** Whether the tools don't fit in one row. */
  isCompact: boolean;
};

const groups: ToolKind[][] = [['highlight', 'underline', 'strikethrough'], ['pen', 'highlighter', 'eraser'], ['comment', 'textBox']];
const shapes = ['rectangle', 'ellipse', 'line', 'arrow'] as const satisfies ToolKind[];
const isShape = (kind: ToolKind | null) => shapes.some(shape => shape === kind);
// Where space is short, each of these has one place in the main row: its chosen tool, or else its first.
const compactGroups: ToolKind[][] = [['highlight', 'underline', 'strikethrough'], ['pen', 'highlighter'], ['eraser'], ['comment', 'textBox', ...shapes]];
const toolNames: Record<ToolKind, string> = { ...annotationNames, pen: 'Pen', highlighter: 'Freehand highlighter', eraser: 'Eraser' };

export function PdfToolbar({ tool, onTool, canUndo, canRedo, onUndo, onRedo, style, fingers, selection, pictures, isCompact }: PdfToolbarProps) {
  const [showsMore, setShowsMore] = useState(false);
  const undo = <ToolbarButton label="Undo" icon={<ArrowUTurnLeft />} isDisabled={!canUndo} preventFocusOnPress onPress={onUndo} />;
  const redo = <ToolbarButton label="Redo" icon={<ArrowUTurnRight />} isDisabled={!canRedo} preventFocusOnPress onPress={onRedo} />;
  const toggle = (kind: ToolKind) => <ToolbarToggle key={kind} label={toolNames[kind]} icon={kind === 'eraser' ? <Eraser /> : <AnnotationIcon kind={kind} />}
    isSelected={tool === kind} onPress={() => onTool(tool === kind ? null : kind)} />;
  const shapeMenu = <ShapeMenu tool={tool} onTool={onTool} />;
  const picture = <PictureButton {...pictures} />;
  const drawWithFinger = fingers && <ToolbarToggle label="Draw with finger" icon={<HandPointer />} isSelected={fingers.draw} onPress={() => fingers.setDraw(!fingers.draw)} />;
  const sizes = style && <><WidthMenu {...style} /><TextSizeMenu {...style} /></>;

  if (selection) return <Toolbar label="Selected annotation">
    {undo}
    {redo}
    <ToolbarSeparator />
    {selection.onEdit && <ToolbarButton label="Edit text" icon={<Pen />} onPress={selection.onEdit} />}
    {selection.note && <ToolbarButton label={selection.note.exists ? 'Open note' : 'Add note'} icon={selection.note.exists ? <MessageSquareLines /> : <MessageSquarePlus />} onPress={selection.note.onOpen} />}
    {style && <ColourMenu {...style} />}
    {sizes}
    <ToolbarButton label="Delete" icon={<Bin />} onPress={selection.onDelete} />
  </Toolbar>;
  // With the rest open the main row keeps its first tools, so nothing moves as one is chosen.
  if (isCompact) return <CompactToolbar label="Annotate" moreLabel="More tools" showsMore={showsMore} onShowsMore={setShowsMore} more={<>
    {compactGroups.flatMap(([, ...others]) => others).filter(kind => !isShape(kind)).map(toggle)}
    {shapeMenu}
    {picture}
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
    {shapeMenu}
    {picture}
    {(style || fingers) && <ToolbarSeparator />}
    {style && <ColourMenu {...style} />}
    {sizes}
    {drawWithFinger}
  </Toolbar>;
}

/** The shapes share one place, which shows the chosen one. */
function ShapeMenu({ tool, onTool }: Pick<PdfToolbarProps, 'tool' | 'onTool'>) {
  const chosen = shapes.find(shape => shape === tool);
  return <ChoiceMenu label="Shapes" placement="top" value={chosen ?? null} onChoose={kind => onTool(kind === tool ? null : kind)}
    choices={shapes.map(value => ({ value, label: toolNames[value], icon: <AnnotationIcon kind={value} /> }))}>
    <ToolbarToggle label={chosen ? `Shapes, ${toolNames[chosen].toLowerCase()}` : 'Shapes'} icon={chosen ? <AnnotationIcon kind={chosen} /> : <Shapes />} isSelected={chosen !== undefined} />
  </ChoiceMenu>;
}

const pictureTypes = ['image/png', 'image/jpeg', 'image/webp'];

function PictureButton({ onChoose, onPaste }: PdfToolbarProps['pictures']) {
  const input = useRef<HTMLInputElement>(null);
  if (!onPaste) return <FileTrigger acceptedFileTypes={pictureTypes} onSelect={files => onChoose([...files ?? []])}>
    <ToolbarButton label="Picture" icon={<Image />} />
  </FileTrigger>;
  return <>
    <ChoiceMenu label="Picture" placement="top" value={null} onChoose={choice => { if (choice === 'paste') onPaste(); else input.current?.click(); }}
      choices={[{ value: 'choose', label: 'Choose picture' }, { value: 'paste', label: 'Paste picture' }]}>
      <ToolbarButton label="Picture" icon={<Image />} />
    </ChoiceMenu>
    <input ref={input} type="file" hidden accept={pictureTypes.join()} aria-label="Choose picture"
      onChange={({ target }) => { onChoose([...target.files ?? []]); target.value = ''; }} />
  </>;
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
  const widths = lineWidths[kind] ?? [];
  return <ChoiceMenu label="Line width" placement="top" value={current} onChoose={setWidth}
    choices={widths.map(({ name, value }) => ({ value, label: name, icon: <LineSample width={value} kind={kind} /> }))}>
    <ToolbarButton label={`Line width, ${widths.find(({ value }) => value === current)?.name.toLowerCase() ?? (current === 'mixed' ? 'mixed' : 'custom')}`}
      icon={<LineSample width={current === 'mixed' ? widths[1]?.value ?? 1 : current} kind={kind} />} />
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
