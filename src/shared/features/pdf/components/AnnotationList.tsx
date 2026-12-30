// Every annotation of the open PDF, by page and in order down each page. Choosing one goes to it; each has a menu to edit its
// text or delete it, so annotations can be reached without a pointer.
import { ListGroup, ListRow } from '../../../components/ListRow/ListRow';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { annotationNames, groupAnnotations } from '../annotationGroups';
import type { AnnotationRecord } from '../domain/annotation';
import { AnnotationIcon } from './AnnotationIcon';
import styles from './PdfViewer.module.css';

type AnnotationListProps = {
  records: readonly AnnotationRecord[];
  isDisabled: boolean;
  onGoTo(record: AnnotationRecord): void;
  onEdit(record: AnnotationRecord): void;
  onDelete(record: AnnotationRecord): void;
};

export function AnnotationListDialog({ presentation, isOpen, onClose, ...list }: AnnotationListProps & { presentation: Presentation; isOpen: boolean; onClose(): void }) {
  return <DialogOrSheet presentation={presentation} isOpen={isOpen} title="Annotations" onOpenChange={open => { if (!open) onClose(); }}>
    <AnnotationList {...list} />
  </DialogOrSheet>;
}

export function AnnotationList({ records, isDisabled, onGoTo, onEdit, onDelete }: AnnotationListProps) {
  if (records.length === 0) return <p className={styles.noAnnotations}>No annotations yet.</p>;
  return <div className={styles.list}>{groupAnnotations(records).map(({ page, annotations }) => <ListGroup key={page} title={`Page ${page + 1}`}>
    {annotations.map(record => {
      const name = annotationNames[record.kind], text = record.text.trim().replace(/\s+/g, ' ');
      const label = text ? `${name}: ${text.length > 80 ? `${text.slice(0, 80)}…` : text}` : name;
      return <div key={record.id} className={styles.listed}>
        <ListRow icon={<AnnotationIcon kind={record.kind} />} label={label} onPress={() => onGoTo(record)} />
        <ActionMenu triggerLabel={`Actions for ${label}`} triggerStyle="plain" isDisabled={isDisabled} items={[
          ...record.kind === 'comment' || record.kind === 'textBox' ? [{ id: 'edit', label: 'Edit text' }] : [],
          { id: 'delete', label: 'Delete', isDestructive: true },
        ]} onAction={id => (id === 'edit' ? onEdit : onDelete)(record)} />
      </div>;
    })}
  </ListGroup>)}</div>;
}
