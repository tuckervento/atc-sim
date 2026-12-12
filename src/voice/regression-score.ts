// Scoring for the voice regression tool (Phase 2 PLAN, 2.9; tools/voice-regression/): an
// interpreter's command against a line's expected one, and the run's medians and p95s. Ported
// from Phase 0's scorer (spikes/voice-loop/interp/score.ts), so the numbers compare with
// docs/spikes/voice-loop.md § Findings. Here, not in tools/, so `npm test` runs its tests
// (vitest runs src/ only); it names no airport.
//
// One normalization rule, on both sides: a run of hold-short instructions right after a taxi is
// folded into that taxi's hold-short list, in order. `taxi 31L via A, hs B` and `taxi 31L via A
// hs B` behave the same in the sim but are different objects. Hold-shorts after anything else
// (a crossing, say) stay separate. Nothing else is normalized: `ramp T5` for "the ramp" is a miss.
//
// Exact: deep equality after the rule. Per field: each field is pulled out of both commands as
// a list, in spoken order; a field counts for a line when either side has it, so a missed value
// and an invented one are both wrong. An invalid answer is wrong on every expected field.

import type { HoldShortTarget, Instruction, RouteItem, Transmission } from '../sim/commands.ts';

export const FIELDS = ['callsign', 'types', 'destination', 'route', 'turns', 'holdShorts', 'crossings', 'other'] as const;
export type Field = (typeof FIELDS)[number];

export const FIELD_LABELS: Readonly<Record<Field, string>> = {
  callsign: 'Callsign',
  types: 'Instruction types',
  destination: 'Destination',
  route: 'Route taxiways',
  turns: 'Turns',
  holdShorts: 'Hold-shorts',
  crossings: 'Crossings',
  other: 'Other values',
};

export interface LineScore {
  /** The answer was a command at all. */
  valid: boolean;
  exact: boolean;
  /** null: the field doesn't apply to this line (neither side has it). */
  fields: Record<Field, boolean | null>;
}

export function normalizeCommand(t: Transmission): Transmission {
  const out: Instruction[] = [];
  for (const ins of t.instructions as readonly Instruction[]) {
    const prev = out[out.length - 1];
    if (ins.type === 'hold-short' && prev?.type === 'taxi') {
      out[out.length - 1] = { ...prev, holdShort: [...prev.holdShort, ins.target] };
      continue;
    }
    out.push(ins);
  }
  return { ...t, instructions: out } as Transmission;
}

const turnOf = (r: RouteItem) => `${r.taxiway}:${r.turn}`;
const targetOf = (h: HoldShortTarget) => `${h.kind}:${h.name}`;
const crossOf = (c: { runways: readonly string[]; at: string | null }) => `${c.runways.join('+')}@${c.at}`;

/** Each field's values, in spoken order. An empty list: the command doesn't have the field. */
function extract(t: Transmission): Record<Field, unknown[]> {
  const ins = t.instructions as readonly Instruction[];
  const other = ins.flatMap((i): unknown[] => {
    switch (i.type) {
      case 'atis': return [`atis ${i.letter}`, ...(i.altimeter === null ? [] : [`alt ${i.altimeter}`])];
      case 'handoff': return [`${i.mode} ${i.facility}`, ...(i.frequency === null ? [] : [`freq ${i.frequency}`])];
      case 'expect-delay': return [`delay ${i.minutes}`];
      case 'ground-stop': return [`ground-stop ${i.destination}`];
      case 'release-time': return [`release ${i.time}`];
      default: return [];
    }
  });
  return {
    callsign: [t.callsign],
    types: [ins.map((i) => i.type).join(',')],
    destination: ins.flatMap((i) => (i.type === 'taxi' ? [i.to] : i.type === 'correction' && i.to !== null ? [i.to] : [])),
    route: ins.flatMap((i) => (i.type === 'taxi' ? [i.via.map((r) => r.taxiway)] : i.type === 'correction' && i.via !== null ? [i.via.map((r) => r.taxiway)] : [])),
    turns: ins.flatMap((i) => {
      if (i.type === 'taxi') return i.via.filter((r) => r.turn !== null).map(turnOf);
      if (i.type === 'correction') return [...(i.via ?? []).filter((r) => r.turn !== null).map(turnOf), ...i.turns.map(turnOf)];
      return [];
    }),
    holdShorts: ins.flatMap((i) => {
      if (i.type === 'taxi') return i.holdShort.map(targetOf);
      if (i.type === 'hold-short') return [targetOf(i.target)];
      if (i.type === 'correction' && i.holdShort !== null) return i.holdShort.map(targetOf);
      return [];
    }),
    crossings: ins.flatMap((i) => (i.type === 'cross' ? [crossOf(i)] : i.type === 'correction' && i.cross !== null ? [crossOf(i.cross)] : [])),
    other,
  };
}

/** Deep equality of the JSON values commands are made of, whatever their key order. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null || Array.isArray(b)) return false;
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = Object.keys(ao);
  return keys.length === Object.keys(bo).length && keys.every((k) => Object.hasOwn(bo, k) && same(ao[k], bo[k]));
}

export interface Tally {
  lines: number;
  valid: number;
  exact: number;
  /** `of`: the lines the field counted for. */
  fields: Record<Field, { correct: number; of: number }>;
}

export function tally(scores: readonly LineScore[]): Tally {
  const fields = Object.fromEntries(FIELDS.map((f) => [f, { correct: 0, of: 0 }])) as Record<Field, { correct: number; of: number }>;
  for (const s of scores) {
    for (const f of FIELDS) {
      const v = s.fields[f];
      if (v === null) continue;
      fields[f].of++;
      if (v) fields[f].correct++;
    }
  }
  return { lines: scores.length, valid: scores.filter((s) => s.valid).length, exact: scores.filter((s) => s.exact).length, fields };
}

/** `got`: the interpreter's command, or null when its answer wasn't one. */
export function scoreLine(expected: Transmission, got: Transmission | null): LineScore {
  const want = normalizeCommand(expected);
  const exp = extract(want);
  const fields = {} as Record<Field, boolean | null>;
  if (got === null) {
    for (const f of FIELDS) fields[f] = exp[f].length > 0 ? false : null;
    return { valid: false, exact: false, fields };
  }
  const norm = normalizeCommand(got);
  const g = extract(norm);
  for (const f of FIELDS) fields[f] = exp[f].length === 0 && g[f].length === 0 ? null : same(exp[f], g[f]);
  return { valid: true, exact: same(want, norm), fields };
}

// ---- latency -----------------------------------------------------------------------------

export interface StageStats {
  n: number;
  median: number | null;
  p95: number | null;
}

/**
 * Nearest rank, the ceil(p·n)-th smallest, as Phase 0's and 2.7's reports compute it
 * (src/server/voice-report.ts has its own copy). null with no samples.
 */
function nearestRank(sorted: readonly number[], p: number): number | null {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? null;
}

export function stageStats(values: readonly number[]): StageStats {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, median: nearestRank(sorted, 0.5), p95: nearestRank(sorted, 0.95) };
}

/**
 * A line whose right outcome is a refusal (fixture `refusal`): exact when the answer wasn't a
 * command. A command is wrong on every field it has (the expected has none).
 */
export function scoreRefusal(got: Transmission | null): LineScore {
  const fields = {} as Record<Field, boolean | null>;
  const g = got === null ? null : extract(normalizeCommand(got));
  for (const f of FIELDS) fields[f] = g === null || g[f].length === 0 ? null : false;
  return { valid: got !== null, exact: got === null, fields };
}
