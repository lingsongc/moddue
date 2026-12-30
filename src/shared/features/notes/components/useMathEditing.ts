// The one equation of a note that is open for editing in place: opening it, writing its changes and leaving it. An
// equation the field can't safely hold opens as LaTeX instead, and one opened as LaTeX from the field comes back to it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import { showToast } from '../../../components/Toast/toastQueue';
import { fieldCanRead } from '../editor/equation';
import { focusText, whenReachable } from '../editor/focusText';
import { loadMathLive } from '../editor/loadMathLive';
import type { MathLeave, MathSession } from '../editor/noteEditing';
import { closedAround, equationChange, holdNode, holdPosition, type HeldPosition } from '../editor/noteInsertion';

type MathOptions = { editor: Editor; canEdit: boolean;
  /** closed: the LaTeX was closed; at is null when the equation is gone. */
  editSource(position: number, closed?: (at: number | null) => void): void };

const changedElsewhere = 'This equation was changed or removed on another device or tab.';
export const isEquation = (name: string) => name === 'inlineMath' || name === 'blockMath';

export function useMathEditing({ editor, canEdit, editSource }: MathOptions) {
  const [math, setMath] = useState<MathSession | null>(null);
  const current = useRef<MathSession | null>(null);
  const latest = useRef({ canEdit, editSource });
  latest.current = { canEdit, editSource };

  const actions = useMemo(() => {
    const canChange = () => latest.current.canEdit && !editor.isDestroyed;
    const equationAt = (position: number | null) => {
      const node = position === null || editor.isDestroyed ? null : editor.state.doc.nodeAt(position);
      return node && isEquation(node.type.name) ? { node, position: position! } : null;
    };
    const show = (session: MathSession | null) => {
      current.current = session;
      setMath(session);
    };

    const leave = (how: MathLeave) => {
      const session = current.current;
      if (!session) return;
      show(null);
      if (!canChange()) return;
      const found = equationAt(session.at(editor.state));
      if (!found) return;
      const { node, position } = found;
      const { state } = editor;
      if (how !== 'keep' && !String(node.attrs.latex).trim()) {
        const start = session.spaced && state.doc.resolve(position).nodeBefore?.text?.endsWith(' ') ? position - 1 : position;
        const tr = state.tr.delete(start, position + node.nodeSize);
        if (how !== 'blur') tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(position))));
        editor.view.dispatch(tr);
      } else if (how === 'before' || how === 'after') {
        const side = how === 'before' ? -1 : 1;
        editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(how === 'before' ? position : position + node.nodeSize), side)));
      }
      if (how !== 'blur' && how !== 'keep') focusText(editor);
    };

    const create = (position: number, block: boolean, spaced = false) => {
      const at: HeldPosition = holdNode(editor.state, position);
      const session: MathSession = {
        at, block, spaced, caret: null, field: null,
        inlineOnly: closedAround(editor.state, position) !== null,
        attach: field => { session.field = field; },
        detach: () => {
          session.field = null;
          // A redraw puts a new field back at once; a deletion doesn't.
          setTimeout(() => { if (current.current === session && !session.field && !equationAt(at(editor.state))) session.changedElsewhere(); });
        },
        write: latex => {
          const found = canChange() ? equationAt(at(editor.state)) : null;
          if (found) editor.view.dispatch(editor.state.tr.setNodeMarkup(found.position, null, { ...found.node.attrs, latex }));
        },
        leave: how => { if (current.current === session) leave(how); },
        changedElsewhere: () => {
          if (current.current !== session) return;
          showToast({ message: changedElsewhere, tone: 'error' });
          leave('keep');
        },
        // Asked once focus has settled, as it passes between the field and its toolbar.
        checkFocus: () => setTimeout(() => {
          const focused = document.activeElement;
          if (current.current !== session || !session.field || focused === session.field.element || focused?.closest('[data-math-toolbar]')) return;
          leave('blur');
        }),
        toggleBlock: () => {
          const found = canChange() ? equationAt(at(editor.state)) : null;
          if (!found || session.inlineOnly) return;
          const change = equationChange(editor.state, found.position, found.node, String(found.node.attrs.latex), !block);
          // Cleared first, so the old field's going isn't read as a deletion.
          current.current = null;
          editor.view.dispatch(change.tr);
          let moved: number | null = null;
          editor.state.doc.descendants((node, place) => { if (node === change.node) moved = place; });
          show(moved === null ? null : create(moved, !block));
        },
        editSource: () => {
          const found = equationAt(at(editor.state));
          leave('keep');
          if (found) latest.current.editSource(found.position, reopen);
        },
      };
      return session;
    };

    // Once the dialog is gone, as it gives focus back to what opened it first.
    const reopen = (position: number | null) => {
      if (editor.isDestroyed) return;
      const held = position === null ? null : holdNode(editor.state, position);
      whenReachable(editor.view.dom, () => {
        const now = held && !editor.isDestroyed ? held(editor.state) : null;
        if (now === null) focusText(editor);
        else void open(now, () => focusText(editor));
      });
    };

    // Opening waits for MathLive the first time, so the place is held until then.
    const open = async (position: number, unreadable: (position: number) => void = at => latest.current.editSource(at)) => {
      if (!canChange()) return;
      const held = holdNode(editor.state, position);
      if (current.current?.at(editor.state) === position) return;
      leave('keep');
      // Keys typed before the field takes focus go after the equation rather than replacing it.
      const chosen = equationAt(held(editor.state));
      if (chosen) {
        const { state } = editor;
        editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(chosen.position + chosen.node.nodeSize), 1)));
      }
      const loaded = await loadMathLive().catch(() => null);
      const found = canChange() ? equationAt(held(editor.state)) : null;
      if (!found) return;
      const latex = String(found.node.attrs.latex);
      const block = found.node.type.name === 'blockMath';
      if (!loaded || !fieldCanRead(latex, block) || loaded.validateLatex(latex).length) unreadable(found.position);
      else show(create(found.position, block));
    };

    const insert = async () => {
      if (!canChange()) return;
      const held = holdPosition(editor.state, editor.state.selection.to);
      leave('keep');
      const loaded = await loadMathLive().catch(() => null);
      if (!canChange()) return;
      const before = editor.state.doc.content.size;
      const change = equationChange(editor.state, held(editor.state) ?? editor.state.doc.content.size, null, '', false);
      editor.view.dispatch(change.tr);
      let position: number | null = null;
      editor.state.doc.descendants((node, place) => { if (node === change.node) position = place; });
      if (position === null) return;
      if (loaded) show(create(position, false, editor.state.doc.content.size - before > change.node.nodeSize));
      else latest.current.editSource(position);
    };

    return { open, insert, leave };
  }, [editor]);

  useEffect(() => { if (!canEdit) actions.leave('keep'); }, [canEdit, actions]);
  // Leaving the note is leaving the equation, while the note can still be written to.
  useEffect(() => () => actions.leave('blur'), [actions]);
  const mathAt = useCallback((position: number) => math && !editor.isDestroyed && math.at(editor.state) === position ? math : null, [math, editor]);
  return { math, mathAt, open: actions.open, insert: actions.insert };
}
