// Where the session log goes (Phase 2 PLAN, 2.7; rows in src/voice/session-log.ts). Each
// connection opens its own log; every row is stamped with the server's wall time as it's written.
// The voice server writes JSONL files to a gitignored folder (fileSessionLogs); tests and the smoke
// run keep the rows in memory (memorySessionLogs).

import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { LogRow } from '../voice/session-log.ts';

/** A row before it's stamped. */
export type UnstampedRow = LogRow extends infer R ? (R extends LogRow ? Omit<R, 'at'> : never) : never;

export interface SessionLog {
  /** The file it writes to; null for one kept in memory. */
  readonly path: string | null;
  write(row: UnstampedRow): void;
}

/** Opens one connection's log. */
export type SessionLogOpener = () => SessionLog;

const stamp = (row: UnstampedRow): LogRow => ({ at: new Date().toISOString(), ...row }) as LogRow;

/**
 * One file per connection in `dir` (created if missing): `session-<ISO time>.jsonl`, with the
 * colons made dashes, and `-2`, `-3`… if two open in the same millisecond. A row is appended as
 * it's written, so a crash loses nothing already logged.
 */
export function fileSessionLogs(dir: string): SessionLogOpener {
  return () => {
    mkdirSync(dir, { recursive: true });
    const base = `session-${new Date().toISOString().replace(/:/g, '-')}`;
    let path = join(dir, `${base}.jsonl`);
    for (let n = 2; existsSync(path); n++) path = join(dir, `${base}-${n}.jsonl`);
    appendFileSync(path, '');
    return {
      path,
      write: (row) => appendFileSync(path, `${JSON.stringify(stamp(row))}\n`),
    };
  };
}

/** Logs kept in memory: `sessions[i]` is the i-th connection's rows. */
export function memorySessionLogs(): { open: SessionLogOpener; sessions: LogRow[][] } {
  const sessions: LogRow[][] = [];
  return {
    sessions,
    open: () => {
      const rows: LogRow[] = [];
      sessions.push(rows);
      return { path: null, write: (row) => void rows.push(stamp(row)) };
    },
  };
}
