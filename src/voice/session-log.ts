// The session log's rows (Phase 2 PLAN, 2.7; PRD §6.1: text only, no audio). The voice server
// writes one JSONL file per connection (src/server/session-log.ts), and every row gets `at`, the
// server's wall time on writing it. Two kinds of row come from the server, which knows what each
// request cost; two come from the browser, which has the sim and the radio:
// - `session`: the connection opened (server)
// - `request`: one paid call finished or failed, with its timings and cost (server)
// - `transmission`: one spoken transmission, from what was heard to the answer's first sample (browser)
// - `line`: one airing of a radio line (browser): a line cut by pause and replayed is two. A line
//   already heard, replayed from the browser's kept audio (2.12), is marked: it sent no speak
//   request, so it has no request row and costs nothing
// - `typed`: one typed, drawn or key transmission (browser, 3A.7): its text and the sim's answer.
//   Its readback is in the `line` rows
// - `withheld`: a row that held an API key, not written (server)
//
// The browser's rows arrive as `log` messages and are checked field by field (parseLogRow), so
// nothing but these fields can reach the file.

import type { InterpretTimings, SpeakTimings, SttTimings } from './protocol.ts';
import type { Speaker } from './lines.ts';

/** One event of the sim's answer to a command; `text` is its event-log line, null when it has none (command-applied). */
export interface AnswerEvent {
  event: string;
  text: string | null;
}

/** Page times (performance.now, ms) are the browser's clock; the timings are the server's. */
export interface TransmissionRow {
  kind: 'transmission';
  /** 1, 2, …: the order the player made them in. */
  n: number;
  /** The final transcript; null when speech-to-text failed. */
  heard: string | null;
  /** Whom it was for, as far as the game could tell. */
  callsign: string | null;
  /** The command, in terse syntax; null when not understood. */
  command: string | null;
  /** Why it wasn't understood; null when it was. */
  notUnderstood: string | null;
  /** What applyCommand answered (empty when not understood). */
  answer: AnswerEvent[];
  /** What went on the air in reply; null for no reply (not on ground's frequency). */
  readback: string | null;
  voice: string | null;
  /** The key's release. */
  releasedAt: number;
  /** The clock's start: the last release before the answer (PRD §6.3). Null when no answer played. */
  from: number | null;
  /** The answer's first sample out of the speakers. */
  firstSample: number | null;
  endToEndMs: number | null;
  /** endToEndMs less the answer's wait for the frequency (3D.2). Not in logs from before 3D.2, which still report (voice-report.ts). */
  pipelineMs: number | null;
  stt: SttTimings | null;
  interpreter: InterpretTimings | null;
  /** A failure on the way (speech-to-text, the interpreter, the spend cap), or in applying it (`answer` is then empty, though it may have taken effect). */
  error: string | null;
  /** Which interpreter read it (2.10): strict JSON, or terse output. */
  interp: 'json' | 'terse';
}

/** One airing, on the radio's clock (page ms). `end`: played through; `cut`: stopped by pause. */
export interface LineRow {
  kind: 'line';
  clip: number;
  /** New rows are always 'pilot'; 'tower' is only in logs written before P.12, which still load. */
  speaker: Speaker | 'tower';
  callsign: string | null;
  voice: string;
  text: string;
  start: number;
  end: number | null;
  cut: number | null;
  /** Its audio was a line already heard, kept in the browser (2.12), not a speak request. */
  replayed: boolean;
  /** Silences mid-line (3D.2): chunks that came after the audio before them ran out (radio-audio.ts's Gaps). Not in logs from before 3D.2. */
  gaps: number;
  gapMs: number;
}

/**
 * The end-of-session report (3A.5; src/web/game/report.ts), when the session ends: how it ended,
 * and its rows, a count with its rates or a single value.
 */
export interface ReportLogRow {
  kind: 'report';
  title: string;
  ended: string[];
  rows: (({ label: string; total: number; perHour: number | null; peakPerHour: number } | { label: string; value: string }) & { details?: string[] })[];
}

/** One typed, drawn or key transmission on ground's frequency (3A.7): its terse text and what applyCommand answered. */
export interface TypedRow {
  kind: 'typed';
  text: string;
  callsign: string | null;
  answer: AnswerEvent[];
}

/** The rows the browser sends. */
export type BrowserRow = TransmissionRow | LineRow | ReportLogRow | TypedRow;

export interface SessionRow {
  kind: 'session';
  /** The server run's --max-spend. */
  maxSpendUsd: number;
}

export type RequestRow =
  | { kind: 'request'; service: 'stt'; id: number; timings: SttTimings }
  | { kind: 'request'; service: 'interpret'; id: number; timings: InterpretTimings }
  | { kind: 'request'; service: 'speak'; id: number; voice: string; chars: number; timings: SpeakTimings }
  | { kind: 'request'; service: 'stt' | 'interpret' | 'speak'; id: number; error: string };

export interface WithheldRow {
  kind: 'withheld';
  /** The kind of row that was withheld. */
  what: string;
}

/** A row as written to the file. */
export type LogRow = (SessionRow | RequestRow | BrowserRow | WithheldRow) & { at: string };

// ---- checking the browser's rows ------------------------------------------------------------

type Obj = Record<string, unknown>;
type Check = (v: unknown, path: string) => unknown;

function fail(path: string, what: string): never {
  throw new Error(`log row: ${path} ${what}`);
}

const num: Check = (v, path) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(path, 'must be a number'));
const str: Check = (v, path) => (typeof v === 'string' ? v : fail(path, 'must be a string'));
const bool: Check = (v, path) => (typeof v === 'boolean' ? v : fail(path, 'must be true or false'));
const orNull =
  (check: Check): Check =>
  (v, path) =>
    v === null ? null : check(v, path);
const oneOf =
  (...values: string[]): Check =>
  (v, path) =>
    typeof v === 'string' && values.includes(v) ? v : fail(path, `must be one of ${values.join(', ')}`);

/** An object with exactly these fields; the `optional` ones may be left out (rows written before they existed). */
const shape =
  (fields: Record<string, Check>, optional: string[] = []): Check =>
  (v, path) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(path, 'must be an object');
    const o = v as Obj;
    for (const k of Object.keys(o)) if (!(k in fields)) fail(`${path}.${k}`, 'is not a field');
    const out: Obj = {};
    for (const [k, check] of Object.entries(fields)) {
      if (!(k in o)) {
        if (optional.includes(k)) continue;
        fail(`${path}.${k}`, 'is missing');
      }
      out[k] = check(o[k], `${path}.${k}`);
    }
    return out;
  };

const list =
  (check: Check): Check =>
  (v, path) =>
    Array.isArray(v) ? v.map((x, i) => check(x, `${path}[${i}]`)) : fail(path, 'must be a list');

const sttTimings = shape({ connectMs: num, readyBeforeRelease: bool, finalMs: num, audioMs: num, usd: num });
const interpretTimings = shape({ ms: num, serverMs: orNull(num), newConnection: bool, usd: num });

const transmissionRow = shape({
  kind: oneOf('transmission'),
  n: num,
  heard: orNull(str),
  callsign: orNull(str),
  command: orNull(str),
  notUnderstood: orNull(str),
  answer: list(shape({ event: str, text: orNull(str) })),
  readback: orNull(str),
  voice: orNull(str),
  releasedAt: num,
  from: orNull(num),
  firstSample: orNull(num),
  endToEndMs: orNull(num),
  pipelineMs: orNull(num),
  stt: orNull(sttTimings),
  interpreter: orNull(interpretTimings),
  error: orNull(str),
  interp: oneOf('json', 'terse'),
});

const lineRow = shape({
  kind: oneOf('line'),
  clip: num,
  // Logs from before P.12 have tower speak rows; they still load, new rows are only pilots'.
  speaker: oneOf('pilot', 'tower'),
  callsign: orNull(str),
  voice: str,
  text: str,
  start: num,
  end: orNull(num),
  cut: orNull(num),
  replayed: bool,
  gaps: num,
  gapMs: num,
});

/** A report row's item: a single value, or a count with its rates; with the lines it is made of (3A.16), when it has any. */
const reportItem: Check = (v, path) =>
  v !== null && typeof v === 'object' && 'value' in v
    ? shape({ label: str, value: str, details: list(str) }, ['details'])(v, path)
    : shape({ label: str, total: num, perHour: orNull(num), peakPerHour: num, details: list(str) }, ['details'])(v, path);

const reportRow = shape({ kind: oneOf('report'), title: str, ended: list(str), rows: list(reportItem) });

const typedRow = shape({ kind: oneOf('typed'), text: str, callsign: orNull(str), answer: list(shape({ event: str, text: orNull(str) })) });

/** A browser's row, checked field by field: throws naming the first field that's wrong. */
export function parseLogRow(raw: unknown): BrowserRow {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail('row', 'must be an object');
  const kind = (raw as Obj).kind;
  if (kind === 'transmission') return transmissionRow(raw, 'row') as TransmissionRow;
  if (kind === 'line') return lineRow(raw, 'row') as LineRow;
  if (kind === 'report') return reportRow(raw, 'row') as ReportLogRow;
  if (kind === 'typed') return typedRow(raw, 'row') as TypedRow;
  return fail('row.kind', `must be transmission, line, report or typed, got ${JSON.stringify(kind)}`);
}
