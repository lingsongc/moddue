// A half-typed date or time isn't reported by its field, whose value stays as it was, so forms check the parts shown.
export function hasUnfinishedParts(root: ParentNode | null, fieldId: string): boolean {
  const parts = [...root?.querySelectorAll(`#${fieldId} [role="spinbutton"]`) ?? []];
  const filled = parts.filter(part => part.hasAttribute('aria-valuenow')).length;
  return filled > 0 && filled < parts.length;
}
