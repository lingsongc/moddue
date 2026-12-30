// The toolbar shown in place of the formatting one while an equation is open: one bar with icon tabs for the groups of tools,
// whether the equation is in the text or its own block and its LaTeX beside them, and the chosen group's tools, drawn as
// math, below.
import { Code, FunctionIcon, Omega, PlusForwardSlashMinus, TriangleRight } from '@keyline-icons/react';
import {
  Function as FunctionFill, Omega as OmegaFill, PlusForwardSlashMinus as PlusForwardSlashMinusFill, TriangleRight as TriangleRightFill,
} from '@keyline-icons/react/fill';
import { Fragment, useState, type ReactNode } from 'react';
import type { PressEvent } from 'react-aria-components';
import { Tabs } from '../../../components/Tabs/Tabs';
import { ToolbarButton, ToolbarRow, ToolbarSeparator, ToolbarSurface } from '../../../components/Toolbar/Toolbar';
import { renderEquation } from '../editor/equation';
import type { MathSession } from '../editor/noteEditing';
import { mathToolGroups } from './mathTools';
import styles from './NoteToolbar.module.css';

// Constants from this app, drawn as the equations in notes are.
const face = (latex: string) => <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: renderEquation(latex, false) ?? '' }} />;
// A press by mouse or touch leaves the cursor in the equation; one by keyboard keeps focus on the toolbar.
const groupIcons: Record<string, { icon: ReactNode; selectedIcon: ReactNode }> = {
  basic: { icon: <PlusForwardSlashMinus />, selectedIcon: <PlusForwardSlashMinusFill /> },
  functions: { icon: <FunctionIcon />, selectedIcon: <FunctionFill /> },
  trig: { icon: <TriangleRight />, selectedIcon: <TriangleRightFill /> },
  greek: { icon: <Omega />, selectedIcon: <OmegaFill /> },
};
const byKeyboard = (event: PressEvent) => event.pointerType === 'keyboard' || event.pointerType === 'virtual';

export function MathToolbar({ math }: { math: MathSession }) {
  const [group, setGroup] = useState(mathToolGroups[0].id);
  return <div className={styles.math} data-math-toolbar onBlur={math.checkFocus} onMouseDown={event => event.preventDefault()}
    // A tab takes focus when clicked, so the cursor is put back; a click from the keyboard has no detail. Caught on the way
    // down, since the tab stops the click.
    onClickCapture={event => { if (event.detail > 0 && (event.target as Element).closest('[role="tab"]')) math.field?.focus(); }}
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      math.field?.focus();
    }}>
    <ToolbarSurface className={styles.mathBar}>
      {/* The two sets of tabs are siblings: one inside the other would show the outer one's tabs. */}
      <Tabs aria-label="Groups of math tools" iconOnly panelClassName={styles.toolPanel} selectedKey={group} onSelectionChange={key => setGroup(String(key))}
        items={mathToolGroups.map(item => ({ id: item.id, label: item.label, ...groupIcons[item.id], children: <ToolbarRow label={item.label}>
          {item.sets.map((tools, index) => <Fragment key={tools[0].label}>
            {index > 0 && <ToolbarSeparator />}
            {tools.map(tool => <ToolbarButton key={tool.label} label={tool.label} icon={face(tool.face)} preventFocusOnPress
              onPress={event => math.field?.insert(tool.template, !byKeyboard(event))} />)}
          </Fragment>)}
        </ToolbarRow> }))} />
      <div className={styles.equationControls}>
        {/* A table's cell holds only inline equations, so Block is off there. */}
        <Tabs aria-label="Equation position" panelClassName={styles.noPanel} selectedKey={math.block ? 'block' : 'inline'}
          // Switched once the tab has taken focus, so the new field's own focus comes last.
          onSelectionChange={key => { if ((key === 'block') !== math.block) setTimeout(math.toggleBlock); }}
          items={[{ id: 'inline', label: 'Inline', children: null }, { id: 'block', label: 'Block', isDisabled: math.inlineOnly, children: null }]} />
        <ToolbarRow label="Equation">
          <ToolbarButton label="Edit as LaTeX" icon={<Code />} preventFocusOnPress onPress={math.editSource}>LaTeX</ToolbarButton>
        </ToolbarRow>
      </div>
    </ToolbarSurface>
  </div>;
}
