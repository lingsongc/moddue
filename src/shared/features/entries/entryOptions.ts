// The General and Event choices offered beside a Handbook's modules and task types.
import type { EducationLevel } from '../handbooks/educationLevels';
import { taskCategoriesFor } from '../tasks/domain/task';

export const generalModuleOption = { id: 'general', label: 'General' };
export const eventTypeOption = { id: 'event', label: 'Event' };

export function entryTypeOptions(educationLevel: EducationLevel | null) {
  return [...taskCategoriesFor(educationLevel), eventTypeOption];
}
