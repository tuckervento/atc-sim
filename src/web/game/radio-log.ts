// The radio log (3A.7; PRD §5): a transcript of ground's frequency. Every pilot line as it goes on
// the air, and every player transmission with what the game heard (voice) or its text (typed,
// drawn, or a key's). Hidden by default; L shows it (Q). Pure: the session appends to it (the
// player's side in submit and applyHeard, before the radio hears the answer, so a readback that
// airs at once still follows its transmission; the pilots' side as the radio airs each line).
// Without voice the radio is silent (silent-sink.ts, Q), so the log reads as the frequency would
// sound either way.
//
// Only ground's frequency: a crossing request (R), a tug (T) and exit priorities aren't to the pilots, and aren't in it.

import { TICK_HZ, type SimEvent } from '../../sim/sim.ts';
import type { Interpretation, NotUnderstood } from '../../voice/answer.ts';
import type { TypedRow } from '../../voice/session-log.ts';
import { answerText, formatSimTime, type LogContext } from './event-log.ts';
import { ANSWER_TYPES } from './voice.ts';

export type RadioLogEntry =
  | {
      kind: 'pilot';
      tick: number;
      time: string;
      callsign: string | null;
      text: string;
      /** The radio's clip: a line cut by pause and replayed is one entry. */
      clip: number;
    }
  | {
      kind: 'player';
      tick: number;
      time: string;
      callsign: string | null;
      /** The command in terse syntax, as typed or drawn, or as the game understood it; "not understood", with what was missing where the pilot asks for it. */
      said: string;
      /** Spoken only: the transcript, or "(nothing heard)" when speech-to-text failed. Undefined for typed or drawn. */
      heard?: string;
    };

/** What `said` is for a spoken transmission the game couldn't work out. */
export const NOT_UNDERSTOOD = 'not understood';
/** What `heard` is when speech-to-text failed. */
export const NOTHING_HEARD = '(nothing heard)';

/** The words for a spoken transmission the game couldn't work out, in both logs: with what was missing, where the pilot asks for it. */
export function notUnderstoodText(failed: NotUnderstood): string {
  return failed.missing === 'taxi-limit' ? `${NOT_UNDERSTOOD}: the taxi has no destination or hold-short` : NOT_UNDERSTOOD;
}

const at = (tick: number) => ({ tick, time: formatSimTime(tick / TICK_HZ) });

/** A typed, drawn or key command on the frequency, as its terse text. */
export function logTyped(log: RadioLogEntry[], tick: number, callsign: string | null, text: string): void {
  log.push({ kind: 'player', ...at(tick), callsign, said: text });
}

/** A spoken transmission: what was heard, and what the game made of it. */
export function logSpoken(log: RadioLogEntry[], tick: number, heard: string | null, interpretation: Interpretation): void {
  log.push({
    kind: 'player',
    ...at(tick),
    callsign: interpretation.ok ? interpretation.command.callsign : interpretation.callsign,
    said: interpretation.ok ? interpretation.terse : notUnderstoodText(interpretation),
    heard: heard ?? NOTHING_HEARD,
  });
}

/** A line going on the air; one already logged (cut by pause, aired again) isn't logged twice. */
export function logAired(log: RadioLogEntry[], tick: number, line: { clip: number; callsign: string | null; text: string }): void {
  if (log.some((e) => e.kind === 'pilot' && e.clip === line.clip)) return;
  log.push({ kind: 'pilot', ...at(tick), callsign: line.callsign, text: line.text, clip: line.clip });
}

/**
 * What the log shows for a selection (3A.15; Q: the log is hard to read with every aircraft's lines):
 * with aircraft selected, only the entries whose callsign is one of them (a line with no callsign,
 * a station's, isn't any aircraft's); with none, all of it, the same array.
 */
export function filterLog(log: readonly RadioLogEntry[], selected: readonly string[]): readonly RadioLogEntry[] {
  if (selected.length === 0) return log;
  return log.filter((e) => e.callsign !== null && selected.includes(e.callsign));
}

/** The note that the log is filtered, "DAL4, JBU12 only"; null when it shows everything. */
export function filterLabel(selected: readonly string[]): string | null {
  return selected.length === 0 ? null : `${selected.join(', ')} only`;
}

/** The session log's row for a typed, drawn or key transmission (3A.7): its text and the sim's answer. */
export function typedRow(text: string, callsign: string | null, events: readonly SimEvent[], context: LogContext): TypedRow {
  return {
    kind: 'typed',
    text,
    callsign,
    answer: events.filter((e) => ANSWER_TYPES.has(e.type)).map((e) => ({ event: e.type, text: answerText(e, context) })),
  };
}
