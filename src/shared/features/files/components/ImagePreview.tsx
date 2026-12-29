// An image file shown in a dialog (web view) or bottom sheet (app view), titled with the file's name.
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import styles from './FileList.module.css';

export function ImagePreview({ presentation, name, src, onClose }: { presentation: Presentation; name: string; src: string; onClose(): void }) {
  return <DialogOrSheet presentation={presentation} size="large" isOpen title={name} onOpenChange={open => { if (!open) onClose(); }}
    footer={<Button onPress={onClose}>Close</Button>}>
    <img className={styles.fullImage} src={src} alt={name} />
  </DialogOrSheet>;
}
