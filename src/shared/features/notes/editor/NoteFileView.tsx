// A file in a note's text, shown as a badge with the file's current name.
import type { Extensions } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { fileNode } from '../../../sync/notes/noteText';
import { FileBadge } from '../../files/components/FileBadge';
import { useNoteEditing } from './noteEditing';

export function withFileView(extensions: Extensions): Extensions {
  return extensions.map(extension => extension.name !== fileNode ? extension : extension.extend({
    addNodeView: () => ReactNodeViewRenderer(FileView, { as: 'span',
      // The editor leaves presses and keys on the badge's own buttons to them.
      stopEvent: ({ event }) => event.target instanceof Element && event.target.closest('[data-file-controls]') !== null }),
  }));
}

function FileView({ node, getPos }: ReactNodeViewProps) {
  const { canEdit, files, removeFile } = useNoteEditing();
  const file = files.find(String(node.attrs.id ?? ''));
  return <NodeViewWrapper as="span" data-file-badge>
    <FileBadge name={String(node.attrs.name ?? '')} file={file} isInText onOpen={() => files.open(file)}
      onDownload={options => { if (typeof file !== 'string') files.download(file, options); }}
      onRemove={canEdit ? () => { const position = getPos(); if (position !== undefined) removeFile(position); } : undefined} />
  </NodeViewWrapper>;
}
