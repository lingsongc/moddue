// The viewer's top bar: Close, the PDF's name, a wide window's page and zoom controls, and the menu for the file itself.
import type { ReactNode, Ref } from 'react';
import { Capacitor } from '@capacitor/core';
import { Minus, Plus, Search, X } from '@keyline-icons/react';
import { Heading } from 'react-aria-components';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { ToolbarButton, ToolbarRow, ToolbarSeparator } from '../../../components/Toolbar/Toolbar';
import { useDriveBusy } from '../../files/components/DriveCopyStatus';
import { useDriveActions } from '../../files/components/useDriveActions';
import { useFileCopies } from '../../files/components/useFileCopies';
import type { ListedFile } from '../../files/data-access/attachmentRepository';
import { openElsewhere, openFileMessages } from '../../files/openFile';
import { downloadEntries } from '../../files/saveFileCopy';
import { moduleName, useNotesLibrary } from '../../notes/useNotes';
import { usePdfView } from '../engine/PdfPages';
import { PageButton } from './PageButton';
import styles from './PdfViewer.module.css';

export const openElsewhereLabel = Capacitor.isNativePlatform() ? 'Open in another app' : 'Open in new tab';

/** toolsRef is where the open PDF puts its controls, so the bar and Close are there before it has loaded. */
export function PdfTopBar({ title, onClose, toolsRef, menu }: { title: string; onClose(): void; toolsRef: Ref<HTMLDivElement>; menu: ReactNode }) {
  return <header className={styles.bar}>
    <Button variant="plain" iconOnly icon={<X />} aria-label="Close PDF" onPress={onClose} />
    <Heading slot="title" className={styles.title}>{title}</Heading>
    <div ref={toolsRef} className={styles.tools} />
    {menu}
  </header>;
}

export function PdfTools({ presentation, onFind }: { presentation: Presentation; onFind(): void }) {
  const view = usePdfView();
  return <ToolbarRow label="Pages and zoom">
    <ToolbarButton label="Find in PDF" icon={<Search />} onPress={onFind} />
    <PageButton presentation={presentation} />
    <ToolbarSeparator />
    <ToolbarButton label="Zoom out" icon={<Minus />} isDisabled={!view.canZoomOut} onPress={view.zoomOut} />
    <ToolbarButton label={`Zoom ${Math.round(view.zoom * 100)}%, fit to width`} className={styles.zoom} onPress={view.fitWidth}>{Math.round(view.zoom * 100)}%</ToolbarButton>
    <ToolbarButton label="Zoom in" icon={<Plus />} isDisabled={!view.canZoomIn} onPress={view.zoomIn} />
  </ToolbarRow>;
}

type PdfMenuProps = {
  file: ListedFile;
  presentation: Presentation;
  /** Offered where the bar has no room for its own Find button. */
  onFind: (() => void) | null;
  /** Null while there is no list to show. */
  onAnnotations: (() => void) | null;
  onProblem(message: string | null): void;
  /** Saves what is on the page, so a copy has it; false when something couldn't be saved. */
  onBeforeCopy(): Promise<boolean>;
  password(): string | null;
  /** The contents were cleared from this device while the PDF was open. */
  onMissing(): void;
};

export function PdfMenu({ file, presentation, onFind, onAnnotations, onProblem, onBeforeCopy, password, onMissing }: PdfMenuProps) {
  const { query } = useNotesLibrary();
  const library = query.status === 'loaded' ? query.value : null;
  const copying = useDriveBusy();
  const { moduleId, folderId, filename } = file.attachment;
  const drive = useDriveActions(presentation, { moduleId, folderId, moduleName: id => moduleName(library?.modules ?? [], id),
    foldersOf: saved => library?.placement.path(saved.attachment) ?? [] });
  const copies = useFileCopies({ presentation, onProblem, password });
  const openOutside = async () => {
    onProblem(null);
    const { outcome } = await openElsewhere(file);
    if (outcome === 'confirm') onMissing();
    else if (outcome !== 'opened') onProblem(openFileMessages[outcome]);
  };
  return <>
    <ActionMenu triggerLabel="PDF actions" triggerStyle="plain" items={[
      ...onFind ? [{ id: 'find', label: 'Find in PDF' }] : [],
      ...onAnnotations ? [{ id: 'annotations', label: 'Annotations' }] : [],
      ...downloadEntries(file),
      ...library?.connected ? [{ id: 'save-to-drive', label: 'Save to Google Drive', isDisabled: copying }] : [],
      { id: 'elsewhere', label: openElsewhereLabel },
    ]} onAction={id => {
      if (id === 'find') onFind?.();
      else if (id === 'annotations') onAnnotations?.();
      else if (id === 'download') void onBeforeCopy().then(ready => { if (ready) void copies.start([file]); });
      else if (id === 'download-original') void copies.start([file], { original: true });
      else if (id === 'elsewhere') void openOutside();
      else void onBeforeCopy().then(ready => { if (ready) drive.saveFiles([file], filename); });
    }} />
    {drive.dialog}
    {copies.dialogs}
  </>;
}
