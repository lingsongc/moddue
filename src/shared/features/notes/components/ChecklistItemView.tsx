// How a checklist item is drawn while editing: the shared checkbox beside the item's text. It goes on the editor's node
// set here, because it needs React.
import type { Extensions } from '@tiptap/core';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { Checkbox } from '../../../components/Checkbox/Checkbox';

export function withChecklistView(extensions: Extensions): Extensions {
  return extensions.map(extension => extension.name !== 'taskItem' ? extension : extension.extend({
    addNodeView: () => ReactNodeViewRenderer(ChecklistItem, { as: 'li',
      // The editor leaves presses and keys on the checkbox to the checkbox.
      stopEvent: ({ event }) => event.target instanceof Element && event.target.closest('[data-checklist-box]') !== null }),
  }));
}

function ChecklistItem({ node, editor, updateAttributes }: ReactNodeViewProps) {
  return <NodeViewWrapper data-checklist-item>
    <span data-checklist-box contentEditable={false}>
      <Checkbox aria-label={`Task item checkbox for ${node.textContent || 'empty task item'}`} isSelected={Boolean(node.attrs.checked)}
        onChange={checked => { if (editor.isEditable) updateAttributes({ checked }); }}>{null}</Checkbox>
    </span>
    <NodeViewContent />
  </NodeViewWrapper>;
}
