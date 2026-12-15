// Formats a count with the singular or plural noun, such as "1 task" or "3 tasks".
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Joins counts into a sentence: "2 tasks, 1 event and 1 Handbook". */
export function joinLabels(labels: string[]): string {
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(labels);
}
