// The formatting toolbar floating below a note's text: one Tab stop, with arrow keys between its controls. A press by mouse or touch
// keeps the cursor in the text; one by keyboard keeps focus on the toolbar.
import { useState, type ReactNode } from 'react';
import { Menu, MenuItem, MenuTrigger, Popover, type PressEvent } from 'react-aria-components';
import { ArrowUpRight, Bold, ChevronDown, Code, Italic, Link, List, ListChecks, ListOrdered, Quote, Redo, SquareCode, Strikethrough, Undo, Unlink } from '@keyline-icons/react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NameDialog } from '../../../components/Dialog/NameDialog';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { isAllowedLink } from '../editor/noteExtensions';
import { TableControls } from '../editor/TableControls';
import { InsertMenu, type InsertActions } from './InsertMenu';
import styles from './NoteToolbar.module.css';

type Tool = { id: string; label: string; icon: ReactNode; run(chain: ChainedCommands): ChainedCommands };
type NoteToolbarProps = { editor: Editor; isDisabled: boolean; presentation: Presentation; insert: InsertActions };

const marks: Tool[] = [
  { id: 'bold', label: 'Bold', icon: <Bold />, run: chain => chain.toggleBold() },
  { id: 'italic', label: 'Italic', icon: <Italic />, run: chain => chain.toggleItalic() },
  { id: 'strike', label: 'Strikethrough', icon: <Strikethrough />, run: chain => chain.toggleStrike() },
  { id: 'code', label: 'Code', icon: <Code />, run: chain => chain.toggleCode() },
];
const lists: Tool[] = [
  { id: 'taskList', label: 'Checklist', icon: <ListChecks />, run: chain => chain.toggleTaskList() },
  { id: 'bulletList', label: 'Bullet list', icon: <List />, run: chain => chain.toggleBulletList() },
  { id: 'orderedList', label: 'Numbered list', icon: <ListOrdered />, run: chain => chain.toggleOrderedList() },
];
const blocks: Tool[] = [
  { id: 'blockquote', label: 'Quote', icon: <Quote />, run: chain => chain.toggleBlockquote() },
  { id: 'codeBlock', label: 'Code block', icon: <SquareCode />, run: chain => chain.toggleCodeBlock() },
];
const textStyles = ['Text', 'Heading 1', 'Heading 2', 'Heading 3'];
const levels = [1, 2, 3] as const;

export function NoteToolbar({ editor, isDisabled, presentation, insert }: NoteToolbarProps) {
  const [linking, setLinking] = useState<string | null>(null);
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

  return <>
    <Toolbar label="Formatting" size="small">
      {button('Undo', <Undo />, state.canUndo, event => run(event, chain => chain.undo()))}
      {button('Redo', <Redo />, state.canRedo, event => run(event, chain => chain.redo()))}
      <ToolbarSeparator />
      <MenuTrigger>
        <ToolbarButton className={styles.style} label={`Text style, ${textStyles[state.level]}`} isDisabled={isDisabled}>
          {textStyles[state.level]}<ChevronDown size={16} aria-hidden="true" />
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
      </MenuTrigger>
      <InsertMenu editor={editor} isDisabled={isDisabled} actions={insert} />
      <TableControls editor={editor} isDisabled={isDisabled} />
      <ToolbarSeparator />
      {marks.map(toggle)}
      <ToolbarSeparator />
      {button(state.link === null ? 'Link' : 'Edit link', <Link />, true, () => setLinking(state.link ?? ''))}
      {state.link && isAllowedLink(state.link) && button('Open link', <ArrowUpRight />, true, () => { window.open(state.link!, '_blank', 'noopener,noreferrer'); })}
      {state.link !== null && button('Remove link', <Unlink />, true, event => run(event, chain => chain.extendMarkRange('link').unsetLink()))}
      <ToolbarSeparator />
      {lists.map(toggle)}
      <ToolbarSeparator />
      {blocks.map(toggle)}
    </Toolbar>
    {linking !== null && <NameDialog presentation={presentation} title={linking ? 'Edit link' : 'Add link'} label="Link address" initialName={linking}
      failure="Enter a web or email address, such as https://example.com." onClose={() => setLinking(null)}
      onSave={async text => setLink(editor, linkAddress(text))} />}
  </>;
}

/** Completes an address typed without its beginning, and refuses any that isn't a web or email address. */
export function linkAddress(text: string): string {
  const address = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : /^[^\s/@]+@[^\s/@]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
  if (!isAllowedLink(address) || !URL.canParse(address) || /\s/.test(address)) throw new Error('Not a web or email address');
  return address;
}

function setLink(editor: Editor, href: string): void {
  if (editor.state.selection.empty && !editor.isActive('link')) {
    editor.chain().insertContent({ type: 'text', text: href.replace(/^mailto:/, ''), marks: [{ type: 'link', attrs: { href } }] }).run();
  } else editor.chain().extendMarkRange('link').setLink({ href }).run();
}
