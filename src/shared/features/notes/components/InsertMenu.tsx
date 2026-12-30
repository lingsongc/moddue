// The toolbar's Insert menu: a file or image, from this device or Moddue's files, a table, an equation or a divider. A
// table's cell holds one paragraph, so a table or divider can't go in one; in code only a file or image, which goes below.
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import { Plus } from '@keyline-icons/react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { focusText } from '../editor/focusText';
import { scrollClear } from '../editor/scrollClear';

export type InsertActions = { file(): void; equation(): void };

const choices = [
  { id: 'file', label: 'File or image' },
  { id: 'table', label: 'Table' },
  { id: 'equation', label: 'Equation' }, { id: 'divider', label: 'Divider' },
] as const;

export function InsertMenu({ editor, isDisabled, actions }: { editor: Editor; isDisabled: boolean; actions: InsertActions }) {
  const unavailable = useEditorState({ editor, selector: ({ editor: current }) => current.isActive('codeBlock') ? ['table', 'equation', 'divider']
    : current.isActive('table') ? ['table', 'divider'] : [] });
  const act = (id: (typeof choices)[number]['id']) => {
    if (id === 'file') actions.file();
    else if (id === 'equation') actions.equation();
    else {
      // Goes after selected text rather than replacing it.
      const chain = editor.chain().setTextSelection(editor.state.selection.to);
      (id === 'table' ? chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) : chain.setHorizontalRule()).run();
      focusText(editor);
      if (id === 'table') requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const { node } = editor.view.domAtPos(editor.state.selection.from);
        const table = (node instanceof Element ? node : node.parentElement)?.closest('table');
        if (table) scrollClear(table);
      });
    }
  };
  return (
    <MenuTrigger>
      <ToolbarButton label="Insert" icon={<Plus />} isDisabled={isDisabled} />
      <Popover className={menuStyles.popover} placement="top start">
        <Menu className={menuStyles.menu} aria-label="Insert" disabledKeys={unavailable} onAction={key => act(key as Parameters<typeof act>[0])}>
          {choices.map(({ id, label }) => <MenuItem key={id} id={id} className={menuStyles.item}>{label}</MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
