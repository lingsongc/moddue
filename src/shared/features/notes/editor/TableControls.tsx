// The table menu in the toolbar while the cursor is in a table: adding and deleting rows and columns, and deleting the
// table. The first row stays a header, as Markdown tables need.
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import { Table } from '@keyline-icons/react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { selectedRect } from '@tiptap/pm/tables';
import { useEditorState } from '@tiptap/react';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { focusText } from './focusText';

type TableAction = { id: string; label: string; changesHeader?: boolean; run(chain: ChainedCommands): ChainedCommands };

const actions: TableAction[] = [
  { id: 'row-above', label: 'Add row above', changesHeader: true, run: chain => chain.addRowBefore() },
  { id: 'row-below', label: 'Add row below', run: chain => chain.addRowAfter() },
  { id: 'column-left', label: 'Add column left', run: chain => chain.addColumnBefore() },
  { id: 'column-right', label: 'Add column right', run: chain => chain.addColumnAfter() },
  { id: 'delete-row', label: 'Delete row', changesHeader: true, run: chain => chain.deleteRow() },
  { id: 'delete-column', label: 'Delete column', run: chain => chain.deleteColumn() },
  { id: 'delete-table', label: 'Delete table', run: chain => chain.deleteTable() },
];

/** Whether the cursor or any selected cell of the table is in its first row. */
export const selectsFirstRow = (state: EditorState) => selectedRect(state).top === 0;

export function TableControls({ editor, isDisabled }: { editor: Editor; isDisabled: boolean }) {
  const { inTable, unavailable } = useEditorState({ editor, selector: ({ editor: current }) => {
    const isIn = current.isActive('table');
    return { inTable: isIn, unavailable: !isIn ? [] : actions
      .filter(action => (action.changesHeader && selectsFirstRow(current.state)) || !action.run(current.can().chain()).run()).map(action => action.id) };
  } });
  if (!inTable) return null;
  return <MenuTrigger>
    <ToolbarButton label="Table" icon={<Table />} isDisabled={isDisabled} />
    <Popover className={menuStyles.popover} placement="top start">
      <Menu className={menuStyles.menu} aria-label="Table" disabledKeys={unavailable} onAction={key => {
        actions.find(action => action.id === key)?.run(editor.chain()).run();
        focusText(editor);
      }}>
        {actions.map(({ id, label }) => <MenuItem key={id} id={id} className={menuStyles.item}
          data-destructive={id.startsWith('delete') || undefined}>{label}</MenuItem>)}
      </Menu>
    </Popover>
  </MenuTrigger>;
}
