// The annotation toolbar floating over a PDF's pages: the tools with the chosen one's options, or, while an
// annotation is selected, what can be changed about it. One Tab stop, with arrow keys between its controls.
import { ChevronDown, Eraser, HandPointer, Pen, Redo, Bin, Undo } from '@keyline-icons/react';
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import { annotationNames } from '../annotationGroups';
import { colours, lineWidths, textSizes, type AnnotationColour } from '../annotationStyles';
import type { AnnotationKind } from '../domain/annotation';
import type { ToolKind } from '../engine/annotationTools';
import { AnnotationIcon } from './AnnotationIcon';
import styles from './PdfViewer.module.css';

/** What the colour, line width and text size controls show and change: the chosen tool, or the selected annotation. */
export type StyleTarget = {
  kind: AnnotationKind; colour: string; textSize: number | null; width: number | null;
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
};

const groups: ToolKind[][] = [['highlight', 'underline', 'strikethrough'], ['pen', 'highlighter', 'eraser'], ['comment', 'textBox']];
const toolNames: Record<ToolKind, string> = { ...annotationNames, pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser' };

export function PdfToolbar({ tool, onTool, canUndo, canRedo, onUndo, onRedo, style, fingers, selection }: PdfToolbarProps) {
  return <Toolbar label={selection ? 'Selected annotation' : 'Annotate'}>
    <ToolbarButton label="Undo" icon={<Undo />} isDisabled={!canUndo} preventFocusOnPress onPress={onUndo} />
    <ToolbarButton label="Redo" icon={<Redo />} isDisabled={!canRedo} preventFocusOnPress onPress={onRedo} />
    <ToolbarSeparator />
    {!selection && groups.flatMap((kinds, index) => [
      ...index > 0 ? [<ToolbarSeparator key={index} />] : [],
      ...kinds.map(kind => <ToolbarToggle key={kind} label={toolNames[kind]} icon={kind === 'eraser' ? <Eraser /> : <AnnotationIcon kind={kind} />} isSelected={tool === kind}
        onPress={() => onTool(tool === kind ? null : kind)} />),
    ])}
    {!selection && (style || fingers) && <ToolbarSeparator />}
    {selection?.onEdit && <ToolbarButton label="Edit text" icon={<Pen />} onPress={selection.onEdit} />}
    {style && <StyleControls {...style} />}
    {!selection && fingers && <ToolbarToggle label="Draw with finger" icon={<HandPointer />} isSelected={fingers.draw} onPress={() => fingers.setDraw(!fingers.draw)} />}
    {selection && <ToolbarButton label="Delete" icon={<Bin />} onPress={selection.onDelete} />}
  </Toolbar>;
}

function StyleControls({ kind, colour, textSize, width, setColour, setTextSize, setWidth }: StyleTarget) {
  const widths = kind === 'pen' || kind === 'highlighter' ? lineWidths[kind] : [];
  const current = colours[kind].find(({ value }) => value === colour);
  return <>
    <MenuTrigger>
      <ToolbarButton label={`Colour, ${current?.name ?? 'custom'}`} icon={<Swatch value={colour} />} />
      <Popover className={menuStyles.popover} placement="top">
        <Menu className={menuStyles.menu} aria-label="Colour" selectionMode="single" disallowEmptySelection selectedKeys={current ? [colour] : []} onAction={key => setColour(String(key))}>
          {colours[kind].map(({ name, value }: AnnotationColour) => <MenuItem key={value} id={value} textValue={name} className={`${menuStyles.item} ${styles.choice}`}><Swatch value={value} />{name}</MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>
    {width !== null && <MenuTrigger>
      <ToolbarButton label={`Line width, ${widths.find(({ value }) => value === width)?.name.toLowerCase() ?? 'custom'}`} icon={<LineSample width={width} kind={kind} />} />
      <Popover className={menuStyles.popover} placement="top">
        <Menu className={menuStyles.menu} aria-label="Line width" selectionMode="single" disallowEmptySelection selectedKeys={[String(width)]} onAction={key => setWidth(Number(key))}>
          {widths.map(({ name, value }) => <MenuItem key={value} id={String(value)} textValue={name} className={`${menuStyles.item} ${styles.choice}`}><LineSample width={value} kind={kind} />{name}</MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>}
    {textSize !== null && <MenuTrigger>
      <ToolbarButton label={`Text size, ${textSize}`} className={styles.size}>{textSize}<ChevronDown size={20} aria-hidden="true" /></ToolbarButton>
      <Popover className={menuStyles.popover} placement="top">
        <Menu className={menuStyles.menu} aria-label="Text size" selectionMode="single" disallowEmptySelection selectedKeys={[String(textSize)]} onAction={key => setTextSize(Number(key))}>
          {textSizes.map(size => <MenuItem key={size} id={String(size)} className={`${menuStyles.item} ${styles.choice}`}>{String(size)}</MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>}
  </>;
}

/** Highlighter lines are much wider than pen lines, so they are drawn smaller to fit. */
const LineSample = ({ width, kind }: { width: number; kind: AnnotationKind }) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
  <path d="M4 10h12" stroke="currentColor" strokeWidth={kind === 'highlighter' ? width / 2 : width * 1.5} strokeLinecap="round" />
</svg>;

const Swatch = ({ value }: { value: string }) => <span className={styles.swatch} style={{ background: value }} />;
