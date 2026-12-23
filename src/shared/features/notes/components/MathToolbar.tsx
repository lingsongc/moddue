// The toolbar shown in place of the formatting one while an equation is open: groups of tools drawn as math, whether the
// equation is its own block, and its LaTeX.
import { useState } from 'react';
import type { PressEvent } from 'react-aria-components';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggle } from '../../../components/Toolbar/Toolbar';
import { renderEquation } from '../editor/equation';
import type { MathSession } from '../editor/noteEditing';
import { mathToolGroups } from './mathTools';
import styles from './NoteToolbar.module.css';

// Constants from this app, drawn as the equations in notes are.
const face = (latex: string) => <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: renderEquation(latex, false) ?? '' }} />;
const byKeyboard = (event: PressEvent) => event.pointerType === 'keyboard' || event.pointerType === 'virtual';

export function MathToolbar({ math }: { math: MathSession }) {
  const [group, setGroup] = useState(mathToolGroups[0]);
  // A press by mouse or touch leaves the cursor in the equation; one by keyboard keeps focus on the toolbar.
  const keepField = (event: PressEvent) => { if (!byKeyboard(event)) math.field?.focus(); };

  return <div className={styles.math} data-math-toolbar onBlur={math.checkFocus} onMouseDown={event => event.preventDefault()} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    math.field?.focus();
  }}>
    <Toolbar label="Equation" size="small">
      {mathToolGroups.map(item => <ToolbarToggle key={item.id} label={item.label} icon={face(item.face)} isSelected={item === group}
        preventFocusOnPress onPress={event => { setGroup(item); keepField(event); }} />)}
      <ToolbarSeparator />
      {!math.inlineOnly && <ToolbarToggle label="Block" icon="Block" isSelected={math.block} preventFocusOnPress onPress={math.toggleBlock} />}
      <ToolbarButton label="Edit as LaTeX" preventFocusOnPress onPress={math.editSource}>LaTeX</ToolbarButton>
    </Toolbar>
    <Toolbar key={group.id} label={group.label} size="small">
      {group.tools.map(tool => <ToolbarButton key={tool.label} label={tool.label} icon={face(tool.face)} preventFocusOnPress
        onPress={event => math.field?.insert(tool.template, !byKeyboard(event))} />)}
    </Toolbar>
  </div>;
}
