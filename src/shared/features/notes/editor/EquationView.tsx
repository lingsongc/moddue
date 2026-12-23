// An equation in a note, drawn from its LaTeX. Choosing it opens a math field in its place; one that can't be drawn shows
// its source and says so.
import { useMemo } from 'react';
import type { Extensions } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { renderEquation } from './equation';
import { MathField } from './MathField';
import { useNoteEditing } from './noteEditing';

export function withEquationViews(extensions: Extensions): Extensions {
  return extensions.map(extension => extension.name !== 'inlineMath' && extension.name !== 'blockMath' ? extension : extension.extend({
    addNodeView: () => ReactNodeViewRenderer(EquationView, { as: extension.name === 'blockMath' ? 'div' : 'span',
      // The math field handles its own keys and pointer.
      stopEvent: ({ event }) => Boolean((event.target as Element).closest?.('math-field')) }),
  }));
}

export function Equation({ latex, block }: { latex: string; block: boolean }) {
  const html = useMemo(() => renderEquation(latex || '\\placeholder{}', block), [latex, block]);
  return html === null ? <span data-bad-equation><code>{latex}</code> Can’t show this equation.</span>
    : <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function EquationView({ node, getPos }: ReactNodeViewProps) {
  const { canEdit, editEquation, mathAt } = useNoteEditing();
  const block = node.type.name === 'blockMath';
  const place = getPos();
  const session = canEdit && place !== undefined ? mathAt(place) : null;
  const latex = String(node.attrs.latex ?? '');
  return <NodeViewWrapper as={block ? 'div' : 'span'} data-note-equation={block ? 'block' : 'inline'} data-editable={canEdit || undefined}
    onClick={() => {
      const position = getPos();
      if (!session && canEdit && position !== undefined) editEquation(position);
    }}>
    {session ? <MathField latex={latex} session={session} /> : <Equation latex={latex} block={block} />}
  </NodeViewWrapper>;
}
