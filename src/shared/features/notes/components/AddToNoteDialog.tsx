// Insert → File or image: add from this device, by dropping in the web view or choosing, or pick one already in Moddue's
// files, those in the note's module first. Either way it closes at once.
import { DropZone, FileTrigger, isFileDropItem } from 'react-aria-components';
import { Upload } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useLocalQuery } from '../../../data/localQueries';
import { ChecklistDialog } from '../../files/components/ChecklistDialog';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { attachmentMimeTypes, type AttachmentRecord } from '../../files/domain/attachment';
import { formatFileSize } from '../../files/fileListView';
import { findFiles } from '../editor/fileSearch';
import styles from './AddToNoteDialog.module.css';

type AddToNoteDialogProps = {
  presentation: Presentation;
  moduleId: string | null;
  onUpload(files: readonly File[]): void;
  onChoose(file: AttachmentRecord): void;
  onClose(): void;
};
const none: ReadonlySet<string> = new Set();

export function AddToNoteDialog({ presentation, moduleId, onUpload, onChoose, onClose }: AddToNoteDialogProps) {
  const saved = useLocalQuery(['attachments', 'file-search'], () => attachmentRepository.list()).query;
  const modules = new Map(saved.status === 'loaded' ? saved.value.modules.map(module => [module.id, module.code ?? module.name ?? 'Module']) : []);
  const found = findFiles(saved.status === 'loaded' ? saved.value.files : [], moduleId, '', Infinity);
  const upload = (files: File[]) => {
    if (!files.length) return;
    onUpload(files);
    onClose();
  };
  const choose = <FileTrigger acceptedFileTypes={[...attachmentMimeTypes, '.pdf']} allowsMultiple
    onSelect={list => upload(list ? [...list] : [])}>
    <Button variant="tonal" icon={<Upload />}>Choose from device</Button>
  </FileTrigger>;

  return <ChecklistDialog presentation={presentation} title="Add file or image"
    searchLabel="Search your files" checked={none} picksOne closeLabel="Cancel"
    above={presentation === 'dialog' ? <DropZone className={styles.drop} aria-label="Drop files to add"
      onDrop={event => { void Promise.all(event.items.filter(isFileDropItem).map(item => item.getFile())).then(upload); }}>
      <p>Drop images or PDFs here, or</p>
      {choose}
    </DropZone> : <div className={styles.choose}>{choose}</div>}
    items={found.map(({ attachment }) => ({ id: attachment.id, label: attachment.filename,
      detail: `${attachment.moduleId === null ? 'General' : modules.get(attachment.moduleId) ?? 'Module'} · ${formatFileSize(attachment.byteSize)}` }))}
    emptyText={saved.status === 'loading' ? 'Loading…' : 'No files in Moddue yet'}
    noMatchText="No files match"
    problem={saved.status === 'failed' ? 'Couldn’t load your files. Try again.' : null}
    onToggle={id => {
      const chosen = found.find(file => file.attachment.id === id);
      if (chosen) onChoose(chosen.attachment);
      onClose();
    }} onClose={onClose} />;
}
