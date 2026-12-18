// Link to…: a checklist of the open Handbook's tasks and events, those in the file's own folder first, where ticking links
// the file and unticking removes the link at once.
import { useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useTaskList } from '../../entries/useTaskList';
import { linkRepository } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { linkChoices } from '../fileLinks';
import { useFileLinks } from '../useFileLinks';
import { ChecklistDialog } from './ChecklistDialog';

type LinkToDialogProps = { presentation: Presentation; file: ListedFile; onClose(): void };

export function LinkToDialog({ presentation, file, onClose }: LinkToDialogProps) {
  const entries = useTaskList().query;
  const links = useFileLinks(file.attachment.id).query;
  const [problem, setProblem] = useState<string | null>(null);
  const choices = entries.status === 'loaded' ? linkChoices(entries.value, file.attachment.moduleId) : [];
  const checked = new Set(links.status === 'loaded' ? links.value.map(source => `${source.type}:${source.id}`) : []);
  const loadFailed = entries.status === 'failed' || links.status === 'failed';

  const toggle = async (id: string, on: boolean) => {
    const choice = choices.find(item => item.id === id);
    if (!choice) return;
    setProblem(null);
    try {
      await (on ? linkRepository.link(choice.source, file.attachment.id) : linkRepository.unlink(choice.source, file.attachment.id));
    } catch {
      setProblem('Couldn’t change links. Try again.');
    }
  };

  return <ChecklistDialog presentation={presentation} title="Link to tasks and events" searchLabel="Search tasks and events"
    items={choices} checked={checked} emptyText={entries.status === 'loading' ? 'Loading…' : 'No tasks or events yet'}
    noMatchText="No tasks or events match" problem={problem ?? (loadFailed ? 'Couldn’t load tasks and events. Try again.' : null)}
    onToggle={(id, on) => { void toggle(id, on); }} onClose={onClose} />;
}
