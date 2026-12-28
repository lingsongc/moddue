// The toolbar's Insert menu: a file, which starts the same search as typing @, a table, an image from this device or from
// Moddue's files, an equation or a divider. A table's cell holds one paragraph, so a table or divider can't go in one; code
// takes only an image, which goes below it.
import { useRef } from 'react';
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import { Plus } from '@keyline-icons/react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { focusText } from '../editor/focusText';

export type InsertActions = { file(): void; images(files: readonly File[]): void; chooseImage(): void; equation(): void };

const choices = [
  { id: 'file', label: 'File' },
  { id: 'table', label: 'Table' }, { id: 'image', label: 'Image' }, { id: 'file-image', label: 'Image from your files' },
  { id: 'equation', label: 'Equation' }, { id: 'divider', label: 'Divider' },
] as const;

export function InsertMenu({ editor, isDisabled, actions }: { editor: Editor; isDisabled: boolean; actions: InsertActions }) {
  const picker = useRef<HTMLInputElement>(null);
  const unavailable = useEditorState({ editor, selector: ({ editor: current }) => current.isActive('codeBlock') ? ['file', 'table', 'equation', 'divider']
    : current.isActive('table') ? ['table', 'divider'] : [] });
  const act = (id: (typeof choices)[number]['id']) => {
    if (id === 'file') actions.file();
    else if (id === 'image') picker.current?.click();
    else if (id === 'file-image') actions.chooseImage();
    else if (id === 'equation') actions.equation();
    else {
      // Goes after selected text rather than replacing it.
      const chain = editor.chain().setTextSelection(editor.state.selection.to);
      (id === 'table' ? chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) : chain.setHorizontalRule()).run();
      focusText(editor);
    }
  };
  return <>
    <MenuTrigger>
      <ToolbarButton label="Insert" icon={<Plus />} isDisabled={isDisabled} />
      <Popover className={menuStyles.popover} placement="top start">
        <Menu className={menuStyles.menu} aria-label="Insert" disabledKeys={unavailable} onAction={key => act(key as Parameters<typeof act>[0])}>
          {choices.map(({ id, label }) => <MenuItem key={id} id={id} className={menuStyles.item}>{label}</MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>
    <input ref={picker} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label="Choose images" onChange={event => {
      const files = [...event.target.files ?? []];
      event.target.value = '';
      if (files.length) actions.images(files);
    }} />
  </>;
}
