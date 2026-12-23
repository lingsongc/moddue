// Insert → Image from your files: the images in the note's module and General. Choosing one inserts it and closes; the file
// stays in its list.
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { fileKind } from '../../files/domain/attachment';
import { formatFileSize } from '../../files/fileListView';
import { ChecklistDialog } from '../../files/components/ChecklistDialog';
import { useFiles } from '../../files/useFiles';

type ChooseImageDialogProps = { presentation: Presentation; moduleId: string | null; onChoose(id: string): void; onClose(): void };
const none: ReadonlySet<string> = new Set();

export function ChooseImageDialog({ presentation, moduleId, onChoose, onClose }: ChooseImageDialogProps) {
  const own = useFiles(moduleId).query;
  const general = useFiles(null).query;
  const isLoading = own.status === 'loading' || general.status === 'loading';
  const files = [...own.status === 'loaded' ? own.value.files : [], ...moduleId !== null && general.status === 'loaded' ? general.value.files : []]
    .filter(file => fileKind(file.attachment.mimeType) === 'image');
  return <ChecklistDialog presentation={presentation} title="Choose an image" searchLabel="Search images" checked={none}
    items={files.map(({ attachment }) => ({ id: attachment.id, label: attachment.filename,
      detail: `${attachment.moduleId === null ? 'General' : own.status === 'loaded' ? own.value.name : 'Module'} · ${formatFileSize(attachment.byteSize)}` }))}
    emptyText={isLoading ? 'Loading…' : 'No images in your files yet'} noMatchText="No images match"
    problem={own.status === 'failed' || general.status === 'failed' ? 'Couldn’t load your files. Try again.' : null}
    onToggle={id => { onChoose(id); onClose(); }} onClose={onClose} />;
}
