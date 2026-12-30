// The annotation toolbar floating over a PDF's pages: the tools with the chosen one's colour and text size, or, while an
// annotation is selected, what can be changed about it. One Tab stop, with arrow keys between its controls.
import { ChevronDown, Pen, Redo, Bin, Undo } from '@keyline-icons/react';
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import { annotationNames } from '../annotationGroups';
import { colours, textSizes, type AnnotationColour, type MarkKind } from '../annotationStyles';
import { AnnotationIcon } from './AnnotationIcon';
import styles from './PdfViewer.module.css';

/** What the colour and size controls show and change: the chosen tool, or the selected annotation. */
export type StyleTarget = { kind: MarkKind; colour: string; textSize: number | null; setColour(value: string): void; setTextSize(size: number): void };

type PdfToolbarProps = {
  tool: MarkKind | null;
  onTool(kind: MarkKind | null): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  style: StyleTarget | null;
  /** What is selected, if anything; onEdit where it has text to edit. */
  selection: { onEdit: (() => void) | null; onDelete(): void } | null;
};

const groups: MarkKind[][] = [['highlight', 'underline', 'strikethrough'], ['comment', 'textBox']];

export function PdfToolbar({ tool, onTool, canUndo, canRedo, onUndo, onRedo, style, selection }: PdfToolbarProps) {
  return <Toolbar label={selection ? 'Selected annotation' : 'Annotate'}>
    <ToolbarButton label="Undo" icon={<Undo />} isDisabled={!canUndo} preventFocusOnPress onPress={onUndo} />
    <ToolbarButton label="Redo" icon={<Redo />} isDisabled={!canRedo} preventFocusOnPress onPress={onRedo} />
    <ToolbarSeparator />
    {!selection && groups.flatMap(kinds => [
      ...kinds.map(kind => <ToolbarToggle key={kind} label={annotationNames[kind]} icon={<AnnotationIcon kind={kind} />} isSelected={tool === kind}
        onPress={() => onTool(tool === kind ? null : kind)} />),
      ...kinds === groups[0] ? [<ToolbarSeparator key="line" />] : [],
    ])}
    {!selection && style && <ToolbarSeparator />}
    {selection?.onEdit && <ToolbarButton label="Edit text" icon={<Pen />} onPress={selection.onEdit} />}
    {style && <StyleControls {...style} />}
    {selection && <ToolbarButton label="Delete" icon={<Bin />} onPress={selection.onDelete} />}
  </Toolbar>;
}

function StyleControls({ kind, colour, textSize, setColour, setTextSize }: StyleTarget) {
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

const Swatch = ({ value }: { value: string }) => <span className={styles.swatch} style={{ background: value }} />;
