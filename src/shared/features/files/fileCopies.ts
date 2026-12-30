// Downloading one or more files, a question at a time: which copy to make of annotated PDFs, whether to use mobile data, and
// what to do about a copy that couldn't be made.
import type { CopyForm as AnnotatedForm } from '../pdf/engine/annotatedCopy';
import type { ListedFile } from './data-access/attachmentRepository';
import { openFileMessages } from './openFile';
import type { SaveCopyResult } from './saveFileCopy';

export type CopyForm = AnnotatedForm;
type FileForm = CopyForm | 'original';
type Copy = { file: ListedFile; form: FileForm };
/** copies starts with the one the question is about. */
export type CopyStep = { kind: 'form'; files: readonly ListedFile[]; making: boolean }
  | { kind: 'confirm'; copies: readonly Copy[] }
  | { kind: 'failed'; copies: readonly Copy[]; isLocked: boolean; confirmed: boolean };

type FileCopiesOptions = {
  /** The files as they are now, because annotations can be newer than the list a file came from. */
  list(ids: readonly string[]): Promise<readonly ListedFile[]>;
  save(file: ListedFile, options: { form: FileForm; confirmed: boolean; signal: AbortSignal }): Promise<SaveCopyResult>;
  onProblem(problem: string | null): void;
};

export function createFileCopies({ list, save, onProblem }: FileCopiesOptions) {
  const listeners = new Set<() => void>();
  // Several downloads can be going at once. Each has at most one question, named by its controller, and they are asked in turn.
  let questions: readonly { download: AbortController; step: CopyStep }[] = [];
  const ask = (download: AbortController, step: CopyStep | null) => {
    const index = questions.findIndex(question => question.download === download);
    if (step) questions = index < 0 ? [...questions, { download, step }] : questions.map((question, at) => at === index ? { download, step } : question);
    else if (index < 0) return;
    else questions = questions.filter((_, at) => at !== index);
    listeners.forEach(listener => listener());
  };
  const asked = <K extends CopyStep['kind']>(kind: K) => {
    const first = questions[0];
    return first?.step.kind === kind ? { download: first.download, step: first.step as Extract<CopyStep, { kind: K }> } : null;
  };
  const run = async (download: AbortController, copies: readonly Copy[], confirmed = false) => {
    const { signal } = download;
    for (const [index, { file, form }] of copies.entries()) {
      const { outcome } = await save(file, { form, confirmed, signal });
      if (signal.aborted || outcome === 'cancelled') return;
      if (outcome === 'saved') continue;
      const left = copies.slice(index);
      if (outcome === 'confirm') ask(download, { kind: 'confirm', copies: left });
      else if (outcome === 'copy-locked' || outcome === 'copy-failed') ask(download, { kind: 'failed', copies: left, isLocked: outcome === 'copy-locked', confirmed });
      else { ask(download, null); onProblem(openFileMessages[outcome]); }
      return;
    }
    ask(download, null);
  };

  return {
    /** The question to show now. */
    state: () => questions[0]?.step ?? null,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async start(chosen: readonly ListedFile[], { original = false } = {}) {
      const download = new AbortController();
      onProblem(null);
      if (original) { await run(download, chosen.map(file => ({ file, form: 'original' }))); return; }
      const now = new Map((await list(chosen.map(({ attachment }) => attachment.id)).catch(() => [])).map(file => [file.attachment.id, file]));
      const files = chosen.map(file => now.get(file.attachment.id) ?? file);
      if (files.some(({ annotated }) => annotated)) ask(download, { kind: 'form', files, making: false });
      else await run(download, files.map(file => ({ file, form: 'original' })));
    },
    async choose(form: CopyForm) {
      const question = asked('form');
      if (!question || question.step.making) return;
      const { download, step: { files } } = question;
      ask(download, { kind: 'form', files, making: true });
      await run(download, files.map(file => ({ file, form: file.annotated ? form : 'original' })));
    },
    /** The person agreed to use mobile data. */
    async agree() {
      const question = asked('confirm');
      if (!question) return;
      ask(question.download, null);
      await run(question.download, question.step.copies, true);
    },
    async takeOriginal() {
      const question = asked('failed');
      if (!question) return;
      const { download, step: { copies: [first, ...rest], confirmed } } = question;
      ask(download, null);
      await run(download, [{ ...first, form: 'original' }, ...rest], confirmed);
    },
    /** Goes on with the files after the one that failed. */
    async skip() {
      const question = asked('failed');
      if (!question) return;
      const { download, step: { copies: [, ...rest], confirmed } } = question;
      ask(download, null);
      await run(download, rest, confirmed);
    },
    /** Stops the download whose question is showing. */
    cancel() {
      const download = questions[0]?.download;
      if (!download) return;
      download.abort();
      ask(download, null);
    },
  };
}
