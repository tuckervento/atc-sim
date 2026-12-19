// Reading the interpreter's answer (PRD §6.1): the model's text becomes a `Transmission`, or
// "not understood". Ported from spikes/voice-loop/interp/shape.ts (`checkShape`, `toTerse`) and
// the answer handling in spikes/voice-loop/live/interp.ts, with hardstand and hangar added.
//
// The check is strict: exact keys, enums, non-empty lists, name, runway, frequency and time
// formats, and the correction rules. A valid answer is then written back as terse text and
// parsed again with the console's parser (src/sim/terse.ts): it must come back deep-equal, so
// nothing passes that the typed console couldn't have produced.
//
// What this doesn't check is left to the sim, which applies the command (`applyCommand`): that
// the callsign is on frequency, that names exist at the airport, that the route connects.
//
// Not understood: the answer carries the callsign when it can tell who was addressed, meaning
// the answer was JSON and named a flight on frequency, so that pilot asks to say again.
// Otherwise it's null, and "station calling Ground" says it. A terse taxi with a route and neither a
// destination nor a hold-short says so (`missing`), so the pilot asks for one (review-fixes 2.1).
// The JSON answer can't be that: its taxi always has a destination or a limit.

import type { Airport } from '../airport/types.ts';
import type { Destination, HoldShortTarget, Instruction, Place, RouteItem, Transmission, TurnFix } from '../sim/commands.ts';
import { KEYWORDS, parseTerse } from '../sim/terse.ts';
import { checkRouteNames } from './route-names.ts';

export type Interpretation =
  | { ok: true; command: Transmission; terse: string }
  | NotUnderstood;

export interface NotUnderstood {
  ok: false;
  /** The flight on frequency it was addressed to, or null when that can't be told. */
  callsign: string | null;
  reason: string;
  /** What the pilot can ask for, where that's known: a taxi's destination or hold-short. */
  missing?: 'taxi-limit';
}

type Obj = Record<string, unknown>;

class ShapeError extends Error {}

function fail(path: string, msg: string): never {
  throw new ShapeError(`${path}: ${msg}`);
}

const NAME = /^[A-Z0-9]+$/;
const LETTER_NAME = /^[A-Z][A-Z0-9]*$/;
const RUNWAY = /^([1-9]|[12]\d|3[0-6])[LCR]?$/;
const CALLSIGN = /^[A-Z][A-Z0-9]*$/;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Deep equality of JSON values: what `JSON.parse` can give and commands are made of. */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && jsonEqual(a[k], b[k]));
  }
  return false;
}

function keys(v: unknown, path: string, expected: string[]): Obj {
  if (!isObj(v)) fail(path, `expected an object, got ${JSON.stringify(v)}`);
  const got = Object.keys(v).sort();
  const want = [...expected].sort();
  if (!jsonEqual(got, want)) fail(path, `keys ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  return v;
}

function name(v: unknown, path: string): string {
  if (typeof v !== 'string' || !NAME.test(v)) fail(path, `expected an uppercase name, got ${JSON.stringify(v)}`);
  return v;
}

function runway(v: unknown, path: string): string {
  if (typeof v !== 'string' || !RUNWAY.test(v)) fail(path, `expected a runway like 31L, got ${JSON.stringify(v)}`);
  return v;
}

function nullOr<T>(v: unknown, f: (x: unknown) => T): T | null {
  return v === null ? null : f(v);
}

function list<T>(v: unknown, path: string, f: (x: unknown, p: string) => T, min: number): T[] {
  if (!Array.isArray(v)) fail(path, `expected an array, got ${JSON.stringify(v)}`);
  if (v.length < min) fail(path, `expected at least ${min} item(s)`);
  return v.map((x, i) => f(x, `${path}[${i}]`));
}

function routeItem(v: unknown, path: string): RouteItem {
  const o = keys(v, path, ['taxiway', 'turn']);
  if (o.turn !== null && o.turn !== 'left' && o.turn !== 'right') fail(`${path}.turn`, `expected left, right or null, got ${JSON.stringify(o.turn)}`);
  return { taxiway: name(o.taxiway, `${path}.taxiway`), turn: o.turn };
}

function target(v: unknown, path: string): HoldShortTarget {
  const o = keys(v, path, ['kind', 'name']);
  if (o.kind === 'runway') return { kind: 'runway', name: runway(o.name, `${path}.name`) };
  if (o.kind === 'taxiway') return { kind: 'taxiway', name: name(o.name, `${path}.name`) };
  return fail(`${path}.kind`, `expected taxiway or runway, got ${JSON.stringify(o.kind)}`);
}

/** A correction's new destination: a clearance limit is given by its holdShort instead (3D.4). */
function place(v: unknown, path: string): Place {
  const d = destination(v, path);
  return d.kind === 'limit' ? fail(`${path}.kind`, "a correction gives a clearance limit as its holdShort's last target, not as 'to'") : d;
}

function destination(v: unknown, path: string): Destination {
  // An open taxi (3D.4): { kind: 'limit', target }, the command's own shape.
  if (isObj(v) && v.kind === 'limit') {
    const o = keys(v, path, ['kind', 'target']);
    return { kind: 'limit', target: target(o.target, `${path}.target`) };
  }
  const o = keys(v, path, ['kind', 'name']);
  const n = (x: unknown) => name(x, `${path}.name`);
  switch (o.kind) {
    case 'runway': return { kind: 'runway', name: runway(o.name, `${path}.name`) };
    case 'ramp': return { kind: 'ramp', name: nullOr(o.name, n) };
    case 'pad': return { kind: 'pad', name: nullOr(o.name, n) };
    case 'penalty-box': return { kind: 'penalty-box', name: nullOr(o.name, n) };
    case 'hardstand': return { kind: 'hardstand', name: nullOr(o.name, n) };
    case 'hangar': return { kind: 'hangar', name: nullOr(o.name, n) };
    default: return fail(`${path}.kind`, `unknown destination kind ${JSON.stringify(o.kind)}`);
  }
}

function crossPart(o: Obj, path: string): { runways: string[]; at: string | null } {
  return {
    runways: list(o.runways, `${path}.runways`, runway, 1),
    at: nullOr(o.at, (x) => name(x, `${path}.at`)),
  };
}

function instruction(v: unknown, path: string): Instruction {
  if (!isObj(v)) fail(path, `expected an object, got ${JSON.stringify(v)}`);
  switch (v.type) {
    case 'taxi': {
      const o = keys(v, path, ['type', 'to', 'via', 'holdShort']);
      return { type: 'taxi', to: destination(o.to, `${path}.to`), via: list(o.via, `${path}.via`, routeItem, 1), holdShort: list(o.holdShort, `${path}.holdShort`, target, 0) };
    }
    case 'hold-short': {
      const o = keys(v, path, ['type', 'target']);
      return { type: 'hold-short', target: target(o.target, `${path}.target`) };
    }
    case 'hold-position': keys(v, path, ['type']); return { type: 'hold-position' };
    case 'continue': keys(v, path, ['type']); return { type: 'continue' };
    case 'cross': {
      const o = keys(v, path, ['type', 'runways', 'at']);
      return { type: 'cross', ...crossPart(o, path) };
    }
    case 'handoff': {
      const o = keys(v, path, ['type', 'mode', 'facility', 'frequency']);
      const mode = o.mode;
      const facility = o.facility;
      if (mode !== 'monitor' && mode !== 'contact') return fail(`${path}.mode`, `got ${JSON.stringify(mode)}`);
      if (facility !== 'tower' && facility !== 'ramp') return fail(`${path}.facility`, `got ${JSON.stringify(facility)}`);
      const frequency = nullOr(o.frequency, (x) => {
        if (typeof x !== 'string' || !/^1(1[89]|2\d|3[0-6])\.\d{0,2}[1-9]$/.test(x)) fail(`${path}.frequency`, `expected MHz like 119.1, got ${JSON.stringify(x)}`);
        return x;
      });
      return { type: 'handoff', mode, facility, frequency };
    }
    case 'correction': {
      const o = keys(v, path, ['type', 'to', 'via', 'turns', 'holdShort', 'cross']);
      const to = nullOr(o.to, (x) => place(x, `${path}.to`));
      const via = nullOr(o.via, (x) => list(x, `${path}.via`, routeItem, 1));
      const turns = list(o.turns, `${path}.turns`, (x, p): TurnFix => {
        const ti = keys(x, p, ['taxiway', 'turn']);
        const t = ti.turn;
        if (t !== 'left' && t !== 'right') return fail(`${p}.turn`, `expected left or right, got ${JSON.stringify(t)}`);
        return { taxiway: name(ti.taxiway, `${p}.taxiway`), turn: t };
      }, 0);
      const holdShort = nullOr(o.holdShort, (x) => list(x, `${path}.holdShort`, target, 1));
      const cross = nullOr(o.cross, (x) => crossPart(keys(x, `${path}.cross`, ['runways', 'at']), `${path}.cross`));
      if (to === null && via === null && turns.length === 0 && holdShort === null && cross === null) fail(path, 'a correction must give at least one part');
      if (via !== null && turns.length > 0) fail(path, "a correction can't have both via and turns");
      return { type: 'correction', to, via, turns, holdShort, cross };
    }
    case 'atis': {
      const o = keys(v, path, ['type', 'letter', 'altimeter']);
      const letter = o.letter;
      if (typeof letter !== 'string' || !/^[A-Z]$/.test(letter)) return fail(`${path}.letter`, `expected one letter A-Z, got ${JSON.stringify(letter)}`);
      const altimeter = nullOr(o.altimeter, (x) => {
        if (typeof x !== 'string' || !/^\d{4}$/.test(x)) fail(`${path}.altimeter`, `expected four digits, got ${JSON.stringify(x)}`);
        return x;
      });
      return { type: 'atis', letter, altimeter };
    }
    case 'say-again': keys(v, path, ['type']); return { type: 'say-again' };
    case 'ground-stop': {
      const o = keys(v, path, ['type', 'destination']);
      const d = o.destination;
      if (typeof d !== 'string' || !LETTER_NAME.test(d)) return fail(`${path}.destination`, `expected a code like ATL, got ${JSON.stringify(d)}`);
      return { type: 'ground-stop', destination: d };
    }
    case 'release-time': {
      const o = keys(v, path, ['type', 'time']);
      const time = o.time;
      if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail(`${path}.time`, `expected HH:MM, got ${JSON.stringify(time)}`);
      return { type: 'release-time', time };
    }
    case 'hold-for-release': keys(v, path, ['type']); return { type: 'hold-for-release' };
    case 'expect-delay': {
      const o = keys(v, path, ['type', 'minutes']);
      const minutes = o.minutes;
      if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1) return fail(`${path}.minutes`, `expected a whole number >= 1, got ${JSON.stringify(minutes)}`);
      return { type: 'expect-delay', minutes };
    }
    default: return fail(`${path}.type`, `unknown instruction type ${JSON.stringify(v.type)}`);
  }
}

/** Throws ShapeError with the first problem. */
function transmission(value: unknown): Transmission {
  const o = keys(value, '$', ['type', 'callsign', 'instructions']);
  if (o.type !== 'transmission') fail('$.type', `expected "transmission", got ${JSON.stringify(o.type)}`);
  const instructions = list(o.instructions, '$.instructions', instruction, 1);
  if (o.callsign === null) {
    if (instructions.length !== 1 || instructions[0]?.type !== 'say-again') fail('$', 'an unknown-station (null callsign) transmission may only contain say-again');
    return { type: 'transmission', callsign: null, instructions: [{ type: 'say-again' }] };
  }
  if (typeof o.callsign !== 'string' || !CALLSIGN.test(o.callsign) || !/\d/.test(o.callsign)) fail('$.callsign', `expected an ICAO callsign like DAL4, got ${JSON.stringify(o.callsign)}`);
  return { type: 'transmission', callsign: o.callsign, instructions };
}

/**
 * The model's answer text as a command, or not understood. `onFrequency`: the callsigns on
 * ground's frequency, which decide whether a not-understood answer names its pilot.
 */
export function readAnswer(text: string, onFrequency: ReadonlySet<string>): Interpretation {
  const notUnderstood = (reason: string, callsign: unknown = null): Interpretation => ({
    ok: false,
    callsign: typeof callsign === 'string' && onFrequency.has(callsign) ? callsign : null,
    reason,
  });
  if (text.trim() === '') return notUnderstood('no answer text');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return notUnderstood(`answer isn't JSON: ${(e as Error).message}`);
  }
  const said = isObj(parsed) ? parsed.callsign : null;
  let command: Transmission;
  try {
    command = transmission(parsed);
  } catch (e) {
    if (e instanceof ShapeError) return notUnderstood(e.message, said);
    throw e;
  }
  const terse = toTerse(command);
  const back = parseTerse(terse);
  if (!back.ok) return notUnderstood(`terse round trip: '${terse}' doesn't parse: ${back.error.message}`, said);
  if (!jsonEqual(back.command, command)) return notUnderstood(`terse round trip: '${terse}' parses to a different object`, said);
  return { ok: true, command, terse };
}

/**
 * A terse answer (Phase 2 PLAN, 2.10: the model answers in the console's syntax, about a tenth of
 * JSON's output tokens) as a command, or not understood. Ported from the spike's
 * `parseTerseAnswer` (interp/shape.ts): the console's parser reads it, and the command then goes
 * through readAnswer's own checks, so it's held to exactly the JSON answer's rules. A line that
 * doesn't parse names its pilot when its first word is a flight on frequency.
 */
export function readTerse(text: string, onFrequency: ReadonlySet<string>, airport?: Airport): Interpretation {
  const line = text.trim();
  if (line === '') return { ok: false, callsign: null, reason: 'no answer text' };
  // P.10: the prompt's answer for a transmission that names no flight. Not understood, no pilot
  // named: "Station calling Ground, say again" plays. ("? say-again" is another thing, below.)
  if (line === '?') return { ok: false, callsign: null, reason: 'the transmission names no flight ("?")' };
  const first = line.split(/\s/, 1)[0] ?? '';
  const notUnderstood = (reason: string): NotUnderstood => ({ ok: false, callsign: onFrequency.has(first) ? first : null, reason });
  if (/[\r\n]/.test(line)) return notUnderstood('terse answer is more than one line');
  const parsed = parseTerse(line);
  if (!parsed.ok) {
    const failed = notUnderstood(`terse answer doesn't parse: ${parsed.error.message}`);
    return parsed.error.kind === 'no-taxi-limit' ? { ...failed, missing: 'taxi-limit' } : failed;
  }
  if (parsed.command.type !== 'transmission') return notUnderstood(`terse answer is a ${parsed.command.type}, not a transmission`);
  const read = readAnswer(JSON.stringify(parsed.command), onFrequency);
  if (airport === undefined || !read.ok) return read;
  const checked = checkRouteNames(airport, read.command);
  if (!checked.ok) return notUnderstood(checked.reason);
  return { ok: true, command: checked.command, terse: toTerse(checked.command) };
}

// ---- terse rendering ---------------------------------------------------------------------

/** A name as the console writes it: `#` before one that starts with a digit or is spelled like a keyword. */
const nm = (n: string) => (/^\d/.test(n) || KEYWORDS.has(n.toLowerCase()) ? `#${n}` : n);
const item = (r: RouteItem) => `${r.turn === 'left' ? 'L:' : r.turn === 'right' ? 'R:' : ''}${nm(r.taxiway)}`;
const tgt = (t: HoldShortTarget) => (t.kind === 'runway' ? t.name : nm(t.name));

function dest(d: Place): string {
  if (d.kind === 'runway') return d.name;
  const word = d.kind === 'penalty-box' ? 'penalty' : d.kind;
  return d.name === null ? word : `${word} ${nm(d.name)}`;
}

function instrTerse(i: Instruction): string {
  switch (i.type) {
    case 'taxi': {
      const via = `via ${i.via.map(item).join(' ')}`;
      // An open taxi (3D.4): no destination, and the limit is the last hold-short.
      if (i.to.kind === 'limit') return `taxi ${via} hs ${[...i.holdShort, i.to.target].map(tgt).join(' ')}`;
      return `taxi ${dest(i.to)} ${via}${i.holdShort.length ? ` hs ${i.holdShort.map(tgt).join(' ')}` : ''}`;
    }
    case 'hold-short': return `hs ${tgt(i.target)}`;
    case 'hold-position': return 'hold';
    case 'continue': return 'continue';
    case 'cross': return `cross ${i.runways.join(' ')}${i.at ? ` at ${nm(i.at)}` : ''}`;
    case 'handoff': return `${i.mode} ${i.facility}${i.frequency ? ` ${i.frequency}` : ''}`;
    case 'correction': {
      const parts: string[] = [];
      if (i.to) parts.push(`to ${dest(i.to)}`);
      if (i.via) parts.push(`via ${i.via.map(item).join(' ')}`);
      if (i.turns.length) parts.push(`turn ${i.turns.map((t) => `${t.turn === 'left' ? 'L:' : 'R:'}${nm(t.taxiway)}`).join(' ')}`);
      if (i.holdShort) parts.push(`hs ${i.holdShort.map(tgt).join(' ')}`);
      if (i.cross) parts.push(`cross ${i.cross.runways.join(' ')}${i.cross.at ? ` at ${nm(i.cross.at)}` : ''}`);
      return `neg ${parts.join(' ')}`;
    }
    case 'atis': return `atis ${i.letter}${i.altimeter ? ` alt ${i.altimeter}` : ''}`;
    case 'say-again': return 'say-again';
    case 'ground-stop': return `ground-stop ${nm(i.destination)}`;
    case 'release-time': return `release ${i.time}`;
    case 'hold-for-release': return 'hold-for-release';
    case 'expect-delay': return `delay ${i.minutes}`;
  }
}

/**
 * A transmission as one terse line, the console's syntax. Adjacent hold-short instructions are
 * written as one `hs` clause (`hs B 4R`), which the parser expands back to one per target.
 */
export function toTerse(t: Transmission): string {
  const chunks: string[] = [];
  const ins: readonly Instruction[] = t.instructions;
  let i = 0;
  while (i < ins.length) {
    const cur = ins[i] as Instruction;
    if (cur.type === 'hold-short') {
      const targets: HoldShortTarget[] = [];
      for (let next = ins[i]; next?.type === 'hold-short'; next = ins[++i]) targets.push(next.target);
      chunks.push(`hs ${targets.map(tgt).join(' ')}`);
      continue;
    }
    chunks.push(instrTerse(cur));
    i++;
  }
  return `${t.callsign ?? '?'} ${chunks.join(', ')}`;
}
