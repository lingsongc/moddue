// Link to…: a checklist of the open Handbook's tasks, events and notes, those in the file's own module first, where ticking links
// the file and unticking removes the link at once. A note with the file in its text stays ticked until it is removed there.
import { useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useTaskList } from '../../entries/useTaskList';
import { useLocalQuery } from '../../../data/localQueries';
import { noteRepository } from '../../notes/data-access/noteStore';
import { linkRepository } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { linkChoices } from '../fileLinks';
import { useFileLinks } from '../useFileLinks';
import { ChecklistDialog } from './ChecklistDialog';

type LinkToDialogProps = { presentation: Presentation; file: ListedFile; onClose(): void };

export function LinkToDialog({ presentation, file, onClose }: LinkToDialogProps) {
  const entries = useTaskList().query;
  const notes = useLocalQuery(['notes'], () => noteRepository.list()).query;
  const links = useFileLinks(file.attachment.id).query;
  const [problem, setProblem] = useState<string | null>(null);
  const choices = entries.status === 'loaded' && notes.status === 'loaded'
    ? linkChoices(entries.value, notes.value.map(item => item.note), file.attachment.moduleId) : [];
  const checked = new Set(links.status === 'loaded' ? links.value.sources.map(source => `${source.type}:${source.id}`) : []);
  const loadFailed = entries.status === 'failed' || notes.status === 'failed' || links.status === 'failed';

  const toggle = async (id: string, on: boolean) => {
    const choice = choices.find(item => item.id === id);
    if (!choice) return;
    setProblem(null);
    if (!on && choice.source.type === 'note' && links.status === 'loaded' && links.value.notesHolding.includes(choice.source.id)) {
      setProblem(`This file is in the text of “${choice.label}”. Remove it there.`);
      return;
    }
    try {
      await (on ? linkRepository.link(choice.source, file.attachment.id) : linkRepository.unlink(choice.source, file.attachment.id));
    } catch {
      setProblem('Couldn’t change links. Try again.');
    }
  };

  return <ChecklistDialog presentation={presentation} title="Link to tasks, events and notes" searchLabel="Search tasks, events and notes"
    items={choices} checked={checked} emptyText={entries.status === 'loading' || notes.status === 'loading' ? 'Loading…' : 'No tasks, events or notes yet'}
    noMatchText="No tasks, events or notes match" problem={problem ?? (loadFailed ? 'Couldn’t load tasks, events and notes. Try again.' : null)}
    onToggle={(id, on) => { void toggle(id, on); }} onClose={onClose} />;
}
