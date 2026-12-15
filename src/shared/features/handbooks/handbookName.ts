// Checks a Handbook name in setup, so a blank name is reported on its field instead of failing as a storage error.
export function handbookNameError(name: string): string | null {
  return name.trim() ? null : 'Enter a Handbook name.';
}
