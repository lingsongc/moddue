// Writes or edits an equation in LaTeX, with a preview as it is typed and whether it sits in the text or on its own line.
import { useId, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { RadioGroup } from '../../../components/RadioGroup/RadioGroup';
import { Equation } from '../editor/EquationView';
import styles from './EquationDialog.module.css';

export type EquationDraft = { latex: string; block: boolean };
type EquationDialogProps = {
  presentation: Presentation;
  /** Null for a new equation. */
  equation: EquationDraft | null;
  /** A table's cell holds only inline equations. */
  inlineOnly: boolean;
  /** Returns what went wrong, or null once saved. */
  onSave(equation: EquationDraft): string | null;
  onClose(): void;
};

export function EquationDialog({ presentation, equation, inlineOnly, onSave, onClose }: EquationDialogProps) {
  const [latex, setLatex] = useState(equation?.latex ?? '');
  const [block, setBlock] = useState(equation?.block ?? false);
  const [problem, setProblem] = useState<string | null>(null);
  const previewLabel = useId();
  const isBlock = block && !inlineOnly;
  const save = () => {
    const failed = latex.trim() ? onSave({ latex: latex.trim(), block: isBlock }) : 'Enter an equation.';
    if (failed) setProblem(failed);
    else onClose();
  };
  return <DialogOrSheet presentation={presentation} isOpen title={equation ? 'Edit equation' : 'Add equation'} onOpenChange={open => { if (!open) onClose(); }}
    footer={<><Button variant="plain" onPress={onClose}>Cancel</Button><Button onPress={save}>Save</Button></>}>
    <div className={styles.form}>
      <TextField label="Equation" description="Written in LaTeX, such as \frac{1}{2}" multiline autoFocus value={latex} isInvalid={problem !== null}
        errorMessage={problem ?? undefined} onChange={text => { setLatex(text); setProblem(null); }} />
      {!inlineOnly && <RadioGroup label="Position" value={block ? 'block' : 'inline'} onChange={value => setBlock(value === 'block')}
        options={[{ value: 'inline', label: 'Inline' }, { value: 'block', label: 'Block' }]} />}
      <div role="group" aria-labelledby={previewLabel}>
        <p id={previewLabel} className={styles.label}>Preview</p>
        <div className={styles.preview}>{latex.trim() && <Equation latex={latex.trim()} block={isBlock} />}</div>
      </div>
    </div>
  </DialogOrSheet>;
}
