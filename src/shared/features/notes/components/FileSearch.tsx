// The list shown while searching for a file with @: matching files, this note's module first, then Upload new file. Focus
// stays in the text, which points to the highlighted choice for assistive technology.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from '@keyline-icons/react';
import { FilePdf, Image } from '@keyline-icons/react/fill';
import type { Editor } from '@tiptap/core';
import { useLocalQuery } from '../../../data/localQueries';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { fileKind, type AttachmentRecord } from '../../files/domain/attachment';
import { formatFileSize } from '../../files/fileListView';
import { findFiles, isSearching, type FileSearch as Search, type FileSearchState } from '../editor/fileSearch';
import styles from './FileSearch.module.css';

type FileSearchProps = { editor: Editor; search: Search; moduleId: string | null; onChoose(file: AttachmentRecord): void; onUpload(): void };

export function FileSearch({ search, ...props }: FileSearchProps) {
  const state = useSyncExternalStore(search.subscribe, search.getState, search.getState);
  return state && createPortal(<Choices {...props} search={search} state={state} />, state.host);
}

function Choices({ editor, search, moduleId, onChoose, onUpload, state: { query } }: FileSearchProps & { state: FileSearchState }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const saved = useLocalQuery(['attachments', 'file-search'], () => attachmentRepository.list()).query;
  const found = useMemo(() => saved.status === 'loaded' ? findFiles(saved.value.files, moduleId, query) : [], [saved, moduleId, query]);
  const modules = saved.status === 'loaded' ? new Map(saved.value.modules.map(module => [module.id, module.code ?? module.name ?? 'Module'])) : new Map<string, string>();
  // Upload is highlighted only once an arrow key reaches it, so Enter after an @ that matches nothing stays a new line.
  const [moved, setMoved] = useState<{ query: string; index: number } | null>(null);
  const active = moved?.query === query ? Math.min(moved.index, found.length) : found.length ? 0 : null;
  const isOpen = isSearching(query, found.length);

  const act = (index: number) => {
    if (index < found.length) onChoose(found[index].attachment);
    else onUpload();
  };
  useEffect(() => {
    search.onKey = event => {
      if (!isOpen || event.isComposing) return false;
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      const count = found.length + 1;
      if (step) setMoved({ query, index: active === null ? (step > 0 ? 0 : count - 1) : (active + step + count) % count });
      else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && active !== null) act(active);
      else return false;
      return true;
    };
    return () => { search.onKey = null; };
  });

  const activeId = isOpen && active !== null ? `${id}-${active}` : null;
  useEffect(() => {
    const text = editor.view.dom;
    if (isOpen) text.setAttribute('aria-controls', id);
    if (activeId) text.setAttribute('aria-activedescendant', activeId);
    return () => {
      text.removeAttribute('aria-controls');
      text.removeAttribute('aria-activedescendant');
    };
  }, [editor, id, isOpen, activeId]);
  useEffect(() => { if (active !== null) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  if (!isOpen) return null;
  const option = (index: number) => ({ id: `${id}-${index}`, role: 'option', 'aria-selected': index === active, className: styles.option,
    onPointerMove: () => { if (index !== active) setMoved({ query, index }); }, onClick: () => act(index) });
  // A press keeps the cursor, and a phone's keyboard, in the text.
  return <div ref={list} id={id} role="listbox" aria-label="Files" className={styles.list} onMouseDown={event => event.preventDefault()}>
    {saved.status === 'loading' && <p className={styles.status}>Loading files…</p>}
    {saved.status === 'failed' && <p className={styles.status}>Couldn’t load your files.</p>}
    {found.map(({ attachment }, index) => <div key={attachment.id} {...option(index)}>
      {fileKind(attachment.mimeType) === 'image' ? <Image size={20} aria-hidden="true" /> : <FilePdf size={20} aria-hidden="true" />}
      <span className={styles.name}>{attachment.filename}</span>
      <span className={styles.detail}>{`${attachment.moduleId === null ? 'General' : modules.get(attachment.moduleId) ?? 'Module'} · ${formatFileSize(attachment.byteSize)}`}</span>
    </div>)}
    <div {...option(found.length)}><Plus size={20} aria-hidden="true" /><span className={styles.name}>Upload new file</span></div>
  </div>;
}
