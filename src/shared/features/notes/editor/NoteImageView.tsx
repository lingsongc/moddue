// An image in a note. A saved image is opened from this device or downloaded; one that can't be shown says why, with its
// description. An image from a web address is a link, because loading it would tell the site the note was opened.
import { useEffect, useRef, useState } from 'react';
import type { Extensions } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import { useLocalQuery } from '../../../data/localQueries';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { formatFileSize } from '../../files/fileListView';
import { onConnectionChange } from '../../files/transfers/connection';
import { isAllowedLink } from './noteExtensions';
import { useNoteEditing } from './noteEditing';
import { imageFileId, imageMessages, type NoteImage } from './noteImages';

type ImageContentProps = { image: NoteImage | null; description: string; onDownload(): void; onRetry(): void };

export function withImageView(extensions: Extensions): Extensions {
  return extensions.map(extension => extension.name !== 'image' ? extension : extension.extend({
    addNodeView: () => ReactNodeViewRenderer(ImageView, {
      // The editor leaves presses and keys on an image's own controls to them.
      stopEvent: ({ event }) => event.target instanceof Element && event.target.closest('[data-image-controls]') !== null }),
  }));
}

function ImageView({ node, getPos }: ReactNodeViewProps) {
  const { canEdit, describeImage, removeImage } = useNoteEditing();
  const source = String(node.attrs.src ?? '');
  const description = String(node.attrs.alt ?? '').trim();
  const fileId = imageFileId(source);
  const act = (action: string) => {
    const position = getPos();
    if (position === undefined) return;
    if (action === 'describe') describeImage(position);
    else removeImage(position);
  };
  return <NodeViewWrapper data-note-image data-drag-handle>
    {fileId === null ? <WebImage source={source} description={description} /> : <SavedImage key={fileId} fileId={fileId} description={description} />}
    {canEdit && <span data-image-controls data-image-menu contentEditable={false}>
      <ActionMenu triggerLabel={description ? `Actions for image: ${description}` : 'Actions for image'} triggerSize="small"
        items={[{ id: 'describe', label: 'Edit description' }, { id: 'remove', label: 'Remove image', isDestructive: true }]} onAction={act} />
    </span>}
  </NodeViewWrapper>;
}

export function WebImage({ source, description }: { source: string; description: string }) {
  if (!isAllowedLink(source)) return <span data-image-note>{description ? `Image: ${description}` : 'Image'}</span>;
  return <span data-image-note><a href={source} target="_blank" rel="noopener noreferrer">{description ? `${description} (${source})` : source}</a></span>;
}

function SavedImage({ fileId, description }: { fileId: string; description: string }) {
  const { images } = useNoteEditing();
  const [image, setImage] = useState<NoteImage | null>(null);
  const [attempt, setAttempt] = useState({ count: 0, confirmed: false });
  const isReady = useRef(false);
  // The note's text can arrive before the image's file, so the image is tried again once anything about the file changes.
  const { query } = useLocalQuery(['attachments', 'image', fileId], () => attachmentRepository.listByIds([fileId]));
  const state = query.status !== 'loaded' ? query.status : [query.value.connected, ...query.value.files.map(file => file.onDevice)].join();

  useEffect(() => onConnectionChange(type => { if (type !== 'none') setAttempt(({ count }) => ({ count: count + 1, confirmed: false })); }), []);
  useEffect(() => {
    if (state === 'loading' || isReady.current) return;
    let left = false;
    void images.open(fileId, { confirmed: attempt.confirmed }).then(opened => {
      if (left) {
        if (opened.status === 'ready') opened.release();
        return;
      }
      isReady.current = opened.status === 'ready';
      setImage(opened);
    });
    return () => { left = true; };
  }, [images, fileId, state, attempt]);
  useEffect(() => () => { if (image?.status === 'ready') image.release(); }, [image]);

  const open = (confirmed: boolean) => {
    setImage(null);
    setAttempt(({ count }) => ({ count: count + 1, confirmed }));
  };
  return <ImageContent image={image} description={description} onDownload={() => open(true)} onRetry={() => open(false)} />;
}

export function ImageContent({ image, description, onDownload, onRetry }: ImageContentProps) {
  if (image?.status === 'ready') return <img src={image.url} alt={description || 'Image without a description'} draggable={false} />;
  return <span data-image-note>
    {image === null ? 'Loading image…' : image.status === 'unavailable' && imageMessages[image.reason]}
    {description && <span>{description}</span>}
    {image && <span data-image-controls contentEditable={false}>
      {image.status === 'ask' ? <Button variant="tonal" onPress={onDownload}>{`Download image (${formatFileSize(image.size)})`}</Button>
        : <Button variant="plain" onPress={onRetry}>Try again</Button>}
    </span>}
  </span>;
}
