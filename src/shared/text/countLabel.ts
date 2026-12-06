// Formats a count with the singular or plural noun, such as "1 task" or "3 tasks".
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
