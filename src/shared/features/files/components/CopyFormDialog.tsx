// Asks what kind of copy to make of PDFs with annotations.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { RadioGroup } from '../../../components/RadioGroup/RadioGroup';
import type { ListedFile } from '../data-access/attachmentRepository';
import type { CopyForm } from '../fileCopies';
import { saveCopyLabel } from '../saveFileCopy';

const options: { value: CopyForm; label: string }[] = [{ value: 'drawn', label: 'Marks drawn in' }, { value: 'editable', label: 'Editable annotations' },
  { value: 'plain', label: 'No annotations' }];
const explanations: Record<CopyForm, string> = {
  drawn: 'Marks show in every PDF app but can’t be changed there. Comments stay as PDF comments, which some apps hide.',
  editable: 'Other PDF apps can change the annotations, but some don’t show them, especially on phones.',
  plain: 'Leaves out all annotations that can be edited in Moddue.',
};

type CopyFormDialogProps = {
  presentation: Presentation;
  files: readonly ListedFile[];
  isMaking: boolean;
  onChoose(form: CopyForm): void;
  onCancel(): void;
};

export function CopyFormDialog({ presentation, files, isMaking, onChoose, onCancel }: CopyFormDialogProps) {
  const [form, setForm] = useState<CopyForm>('drawn');
  const annotated = files.filter(file => file.annotated).length;
  return <DialogOrSheet presentation={presentation} isOpen title={`${saveCopyLabel} ${files.length === 1 ? 'PDF' : 'files'}`} onOpenChange={open => { if (!open) onCancel(); }}
    footer={<>
      <Button variant="plain" onPress={onCancel}>Cancel</Button>
      <Button isPending={isMaking} onPress={() => onChoose(form)}>{saveCopyLabel}</Button>
    </>}>
    <p>{files.length === 1 ? files[0].attachment.filename : `${annotated} of these ${files.length} files ${annotated === 1 ? 'has' : 'have'} annotations.`}</p>
    <RadioGroup label="Annotations" isLabelHidden options={options} value={form} isDisabled={isMaking} description={explanations[form]}
      onChange={value => setForm(value as CopyForm)} />
  </DialogOrSheet>;
}
