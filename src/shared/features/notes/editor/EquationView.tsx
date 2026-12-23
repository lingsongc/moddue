// An equation in a note, drawn from its LaTeX. Choosing it opens the equation to edit; one that can't be drawn shows its
// source and says so.
import { useMemo } from 'react';
import type { Extensions } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { renderEquation } from './equation';
import { useNoteEditing } from './noteEditing';

export function withEquationViews(extensions: Extensions): Extensions {
  return extensions.map(extension => extension.name !== 'inlineMath' && extension.name !== 'blockMath' ? extension : extension.extend({
    addNodeView: () => ReactNodeViewRenderer(EquationView, { as: extension.name === 'blockMath' ? 'div' : 'span' }),
  }));
}

export function Equation({ latex, block }: { latex: string; block: boolean }) {
  const html = useMemo(() => renderEquation(latex, block), [latex, block]);
  return html === null ? <span data-bad-equation><code>{latex}</code> Can’t show this equation.</span>
    : <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function EquationView({ node, getPos }: ReactNodeViewProps) {
  const { canEdit, editEquation } = useNoteEditing();
  const block = node.type.name === 'blockMath';
  return <NodeViewWrapper as={block ? 'div' : 'span'} data-note-equation={block ? 'block' : 'inline'} data-editable={canEdit || undefined}
    onClick={() => {
      const position = getPos();
      if (canEdit && position !== undefined) editEquation(position);
    }}>
    <Equation latex={String(node.attrs.latex ?? '')} block={block} />
  </NodeViewWrapper>;
}
