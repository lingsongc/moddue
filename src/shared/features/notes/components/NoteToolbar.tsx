// The formatting toolbar floating below a note's text: one Tab stop, with arrow keys between its controls. A press by mouse or touch
// keeps the cursor in the text; one by keyboard keeps focus on the toolbar. Where they don't all fit, it shows the most used
// ones, with the rest in rows above that More formatting opens.
import { useState, type ReactNode } from 'react';
import { Menu, MenuItem, MenuTrigger, Popover, type PressEvent } from 'react-aria-components';
import { ArrowUpRight, Bold, ChevronDown, Code, Italic, Link, List, ListChecks, ListOrdered, MoreHorizontal, Quote, Redo, SquareCode, Strikethrough, Undo, Unlink } from '@keyline-icons/react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { Toolbar, ToolbarButton, ToolbarRow, ToolbarSeparator, ToolbarSurface, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { isAllowedLink } from '../editor/noteExtensions';
import { TableControls } from '../editor/TableControls';
import { LinkDialog } from './LinkDialog';
import { InsertMenu, type InsertActions } from './InsertMenu';
import styles from './NoteToolbar.module.css';

type Tool = { id: string; label: string; icon: ReactNode; run(chain: ChainedCommands): ChainedCommands };
type NoteToolbarProps = { editor: Editor; isCompact: boolean; isDisabled: boolean; presentation: Presentation; insert: InsertActions };

const bold: Tool = { id: 'bold', label: 'Bold', icon: <Bold />, run: chain => chain.toggleBold() };
const otherMarks: Tool[] = [
  { id: 'italic', label: 'Italic', icon: <Italic />, run: chain => chain.toggleItalic() },
  { id: 'strike', label: 'Strikethrough', icon: <Strikethrough />, run: chain => chain.toggleStrike() },
  { id: 'code', label: 'Code', icon: <Code />, run: chain => chain.toggleCode() },
];
const marks = [bold, ...otherMarks];
const quickLists: Tool[] = [
  { id: 'taskList', label: 'Checklist', icon: <ListChecks />, run: chain => chain.toggleTaskList() },
  { id: 'bulletList', label: 'Bullet list', icon: <List />, run: chain => chain.toggleBulletList() },
];
const numberedList: Tool = { id: 'orderedList', label: 'Numbered list', icon: <ListOrdered />, run: chain => chain.toggleOrderedList() };
const lists = [...quickLists, numberedList];
const blocks: Tool[] = [
  { id: 'blockquote', label: 'Quote', icon: <Quote />, run: chain => chain.toggleBlockquote() },
  { id: 'codeBlock', label: 'Code block', icon: <SquareCode />, run: chain => chain.toggleCodeBlock() },
];
const textStyles = ['Text', 'Heading 1', 'Heading 2', 'Heading 3'];
const levels = [1, 2, 3] as const;

export function NoteToolbar({ editor, isCompact, isDisabled, presentation, insert }: NoteToolbarProps) {
  const [linking, setLinking] = useState<{ address: string; asksForText: boolean } | null>(null);
  const [showsMore, setShowsMore] = useState(false);
  const state = useEditorState({ editor, selector: ({ editor: current }) => ({
    active: [...marks, ...lists, ...blocks].filter(tool => current.isActive(tool.id)).map(tool => tool.id),
    level: levels.find(level => current.isActive('heading', { level })) ?? 0,
    link: current.isActive('link') ? String(current.getAttributes('link').href ?? '') : null,
    canUndo: current.can().undo(),
    canRedo: current.can().redo(),
  }) });
  const run = (event: PressEvent, command: (chain: ChainedCommands) => ChainedCommands) => {
    const byKeyboard = event.pointerType === 'keyboard' || event.pointerType === 'virtual';
    command(byKeyboard ? editor.chain() : editor.chain().focus()).run();
  };
  const toggle = (tool: Tool) => <ToolbarToggle key={tool.id} label={tool.label} icon={tool.icon} isDisabled={isDisabled} isSelected={state.active.includes(tool.id)}
    preventFocusOnPress onPress={event => run(event, tool.run)} />;
  const button = (label: string, icon: ReactNode, available: boolean, onPress: (event: PressEvent) => void) =>
    <ToolbarButton label={label} icon={icon} isDisabled={isDisabled || !available} preventFocusOnPress onPress={onPress} />;

  const undo = button('Undo', <Undo />, state.canUndo, event => run(event, chain => chain.undo()));
  const redo = button('Redo', <Redo />, state.canRedo, event => run(event, chain => chain.redo()));
  const styleMenu = <MenuTrigger>
        <ToolbarButton className={styles.style} label={`Text style, ${textStyles[state.level]}`} isDisabled={isDisabled}>
          {textStyles[state.level]}<ChevronDown size={20} aria-hidden="true" />
        </ToolbarButton>
        <Popover className={menuStyles.popover} placement="top start">
          <Menu className={menuStyles.menu} aria-label="Text style" selectionMode="single" selectedKeys={[state.level]} onAction={key => {
            const level = levels.find(item => item === Number(key));
            if (level) editor.chain().setHeading({ level }).run();
            else editor.chain().setParagraph().run();
          }}>
            {textStyles.map((label, level) => <MenuItem key={level} id={level} className={menuStyles.item}>{label}</MenuItem>)}
          </Menu>
        </Popover>
      </MenuTrigger>;
  const inserting = <>
    <InsertMenu editor={editor} isDisabled={isDisabled} actions={insert} />
    <TableControls editor={editor} isDisabled={isDisabled} />
  </>;
  const links = <>
    {button(state.link === null ? 'Link' : 'Edit link', <Link />, true,
      () => setLinking({ address: state.link ?? '', asksForText: state.link === null && editor.state.selection.empty }))}
    {state.link && isAllowedLink(state.link) && button('Open link', <ArrowUpRight />, true, () => { window.open(state.link!, '_blank', 'noopener,noreferrer'); })}
    {state.link !== null && button('Remove link', <Unlink />, true, event => run(event, chain => chain.extendMarkRange('link').unsetLink()))}
  </>;

  return <>
    {isCompact ? <ToolbarSurface className={styles.compact}>
      {showsMore && <ToolbarRow label="More formatting" wraps>
        {styleMenu}
        {otherMarks.map(toggle)}
        {links}
        {[numberedList, ...blocks].map(toggle)}
        {redo}
      </ToolbarRow>}
      <ToolbarRow label="Formatting">
        {[...quickLists, bold].map(toggle)}
        <ToolbarSeparator />
        {inserting}
        {undo}
        <ToolbarToggle label="More formatting" icon={<MoreHorizontal />} isSelected={showsMore} isDisabled={isDisabled} preventFocusOnPress onPress={() => setShowsMore(!showsMore)} />
      </ToolbarRow>
    </ToolbarSurface> : <Toolbar label="Formatting">
      {undo}
      {redo}
      <ToolbarSeparator />
      {styleMenu}
      {inserting}
      <ToolbarSeparator />
      {marks.map(toggle)}
      <ToolbarSeparator />
      {links}
      <ToolbarSeparator />
      {lists.map(toggle)}
      <ToolbarSeparator />
      {blocks.map(toggle)}
    </Toolbar>}
    {linking && <LinkDialog presentation={presentation} {...linking} onClose={() => setLinking(null)} onSave={(address, text) => setLink(editor, address, text)} />}
  </>;
}

function setLink(editor: Editor, href: string, text: string): void {
  if (editor.state.selection.empty && !editor.isActive('link')) {
    editor.chain().insertContent({ type: 'text', text: text || href.replace(/^mailto:/, ''), marks: [{ type: 'link', attrs: { href } }] }).run();
  } else editor.chain().extendMarkRange('link').setLink({ href }).run();
}
