// The fields tasks and events share: title, module, type and description, with the open Handbook's modules and task types to choose from.
import { useEffect, useState } from 'react';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { academicRepository } from '../../academic/data-access/academicStore';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { maxDescriptionLength, taskCategoriesFor, taskCategoryLabel } from '../../tasks/domain/task';
import type { EntryKind } from '../../tasks/taskActions';

const generalModule = 'general';
const generalOption = { id: generalModule, label: 'General' };
const eventOption = { id: 'event', label: 'Event' };

export type EntryFieldsState = ReturnType<typeof useEntryFields>;
type EntryFieldProps = { fields: EntryFieldsState; onEdit(): void };
export type EntryTypeState = { isDisabled: boolean; autoFocus: boolean };

export function useEntryFields(initial?: { title: string; moduleId: string | null; description?: string | null; category?: string }) {
  const academicText = useAcademicTerminology();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [moduleId, setModuleId] = useState(initial?.moduleId ?? null);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [chosenType, setTaskType] = useState(initial?.category ?? 'assignment');
  const [moduleOptions, setModuleOptions] = useState([generalOption]);
  const [educationLevel, setEducationLevel] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    academicRepository.loadTimetable().then(current => {
      if (!active) return;
      setModuleOptions([generalOption, ...(current?.modules.map(({ record }) => ({ id: record.id, label: record.code ?? record.name ?? academicText('Module') })) ?? [])]);
      setEducationLevel(current?.handbook.educationLevel ?? null);
    }, () => {});
    return () => { active = false; };
  }, []);
  // The open Handbook's education level decides which types are offered, besides the one an edited task already has; a
  // type it doesn't offer falls back to the first.
  const typeOptions: { id: string; label: string }[] = taskCategoriesFor(educationLevel);
  const savedType = initial?.category;
  if (savedType && !typeOptions.some(option => option.id === savedType)) typeOptions.push({ id: savedType, label: taskCategoryLabel(savedType) });
  const taskType = typeOptions.some(option => option.id === chosenType) ? chosenType : typeOptions[0].id;
  return { title, setTitle, moduleId, setModuleId, taskType, setTaskType, typeOptions, description, setDescription, moduleOptions,
    /** The values as saved. */
    values: () => ({ title: title.trim(), moduleId, description: description.trim() || null }) };
}

export function EntryTitle({ fields, onEdit, placeholder, error, autoFocus }: EntryFieldProps & { placeholder: string; error: string | null; autoFocus: boolean }) {
  return <TextField label="Title" name="title" placeholder={placeholder} value={fields.title} autoFocus={autoFocus}
    onChange={value => { fields.setTitle(value); onEdit(); }}
    validationBehavior="aria" isInvalid={error !== null} errorMessage={error ?? undefined} />;
}

export function EntryModule({ fields, onEdit }: EntryFieldProps) {
  const academicText = useAcademicTerminology();
  return <Selector label={academicText('Module')} name="module" options={fields.moduleOptions} selectedKey={fields.moduleId ?? generalModule}
    onSelectionChange={key => { fields.setModuleId(key === null || key === generalModule ? null : String(key)); onEdit(); }} />;
}

/** The task types, with Event after them when the form can change to one. */
export function EntryType({ fields, onEdit, kind, onKindChange, ...state }: EntryFieldProps & EntryTypeState & { kind: EntryKind; onKindChange?(kind: EntryKind): void }) {
  return <Selector {...state} label="Type" name="type" options={onKindChange ? [...fields.typeOptions, eventOption] : fields.typeOptions}
    selectedKey={kind === 'event' ? eventOption.id : fields.taskType}
    onSelectionChange={key => {
      const next: EntryKind = onKindChange && key === eventOption.id ? 'event' : 'task';
      if (next === 'task') fields.setTaskType(String(key));
      if (next !== kind) onKindChange?.(next);
      onEdit();
    }} />;
}

export function EntryDescription({ fields, onEdit }: EntryFieldProps) {
  return <TextField label="Description" name="description" multiline isRequired={false} maxLength={maxDescriptionLength}
    value={fields.description} onChange={value => { fields.setDescription(value); onEdit(); }} />;
}
