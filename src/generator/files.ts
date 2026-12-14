import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { GENERATED_MARKER } from './pom.js';

export type WriteStatus = 'created' | 'updated' | 'unchanged' | 'skipped';

/**
 * - 'generated': a source file that carries the @generated header. Regenerated on every run,
 *                unless the user deleted the header (= took ownership), in which case it is skipped.
 * - 'once':      scaffolding the user is expected to edit (package.json, README, ...). Written only if missing.
 */
export type WriteMode = 'generated' | 'once';

export function writeManaged(root: string, relPath: string, content: string, mode: WriteMode): WriteStatus {
  const file = join(root, relPath);
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, 'utf8');
    return 'created';
  }
  if (mode === 'once') return 'skipped';

  const existing = readFileSync(file, 'utf8');
  const head = existing.split('\n', 5).join('\n');
  if (!head.includes(GENERATED_MARKER)) return 'skipped';
  if (existing === content) return 'unchanged';
  writeFileSync(file, content, 'utf8');
  return 'updated';
}
