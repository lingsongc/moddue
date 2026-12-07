// Lists files under a folder whose names match a pattern, for checks that scan the source tree.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

export function filesIn(folder: string, pattern: RegExp, recursive = true): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return recursive ? filesIn(path, pattern) : [];
    return pattern.test(entry.name) ? [path] : [];
  });
}
