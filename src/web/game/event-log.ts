// The text event log (PLAN 1.13): one readable, time-stamped line per sim event that matters to
// the player. Pure: the sim's events in, lines out.

import type { Gridlock, SimEvent } from '../../sim/sim.ts';

/**
 * How a line is shown:
 * - `pilot`: a pilot calling ground
 * - `tower`: the simulated tower answering the player
 * - `unable`: the player's instruction didn't take (unable, ambiguous, wrong frequency, no such
 *   aircraft, a tug refused)
 * - `info`: something that happened (takeoff, at the gate, go-around, a turnaround or tow, a
 *   gridlock, the player's tug)
 * - `player`: the player's own input, echoed by the app
 */
export type LogKind = 'pilot' | 'tower' | 'unable' | 'info' | 'player';

export interface LogLine {
  tick: number;
  /** The tick's sim time, formatSimTime. */
  time: string;
  kind: LogKind;
  /** The aircraft it's about, if any. */
  callsign: string | null;
  text: string;
}

/** What the log remembers between batches of events. */
export interface LogState {
  /** Aircraft whose crossing request tower answered "hold": its next approval is the callback. */
  held: string[];
}

export interface LogContext {
  /** Sim ticks per second (the sim's TICK_HZ). */
  tickHz: number;
  /** How a gate id reads, e.g. "T4 gate B25". */
  gateLabel: (gateId: string) => string;
  /**
   * A runway hold line, as the pilot says it: the runways it protects as tower says them (the end
   * in use, else the first end) and the taxiway it's on, if named. Needed for holding-short lines;
   * a log without it throws on one.
   */
  holdLine?: (holdShortId: string) => { runways: string[]; taxiway: string | null };
  /** A ramp entrance's name, e.g. "KG". Needed for an arrival at an entrance; a log without it throws on one. */
  entranceName?: (rampHandoffId: string) => string;
  /** A sim tick as the session's time of day, "15:07" (time-of-day.ts). Needed for release times and ground stops; a log without it throws on one. */
  clock?: (tick: number) => string;
  /** The line for the session's end (session-end.ts). Needed for session-ended; a log without it throws on one. */
  endLine?: (ended: { tick: number; cause: Extract<SimEvent, { type: 'session-ended' }>['cause'] }) => string;
  /** The line for a gridlock (session-end.ts, 3A.8). Needed for gridlock; a log without it throws on one. */
  gridlockLine?: (gridlock: Gridlock) => string;
}

/**
 * How much the log says (3A.25, the dev switch `?log=`): `full`, everything; `quiet`, only what's
 * nowhere else. Q picks the default by playing both.
 */
export const LOG_DETAILS = ['full', 'quiet'] as const;
export type LogDetail = (typeof LOG_DETAILS)[number];

/**
 * The pilots' calls: on the frequency, so in the radio log (radio-log.ts). Except a flight's arrival
 * call when it's already handed off (P.14): not spoken, and nothing for the player to do.
 */
const PILOT_CALLS: ReadonlySet<SimEvent['type']> = new Set(['check-in', 'clear-of-runway', 'arrived', 'holding-short', 'still-holding-short']);

/** What happens in the ordinary run of things, with nothing for the player to do: the map, the counts and the status bar show it. */
const ROUTINE: ReadonlySet<SimEvent['type']> = new Set(['took-off', 'arrived-at-gate', 'turnaround', 'towed-to-hangar', 'atis-changed']);

/** Whether a log with this `detail` says an event (logEvents; most say nothing in any). */
export function logShows(detail: LogDetail, event: Pick<SimEvent, 'type'>): boolean {
  return detail === 'full' || !(PILOT_CALLS.has(event.type) || ROUTINE.has(event.type));
}

export function initialLog(): LogState {
  return { held: [] };
}

/** The lines for `events`, oldest first, and the log's state after them. Events not shown give no line. */
export function logEvents(state: LogState, events: readonly SimEvent[], context: LogContext): { state: LogState; lines: LogLine[] } {
  const lines: LogLine[] = [];
  const held = new Set(state.held);
  for (const event of events) {
    const line = describe(event, held, context, events);
    if (line) lines.push({ tick: event.tick, time: formatSimTime(event.tick / context.tickHz), callsign: event.callsign, ...line });
    // A hold ends with tower's next answer for that aircraft.
    if (event.type === 'crossing-held') held.add(event.callsign);
    else if (event.type === 'crossing-approved' || event.type === 'crossing-unable' || event.type === 'crossing-cancelled') held.delete(event.callsign);
  }
  return { state: { held: [...held] }, lines };
}

/**
 * The log's text for one event of a command's answer (applyCommand's events), or null for one the
 * log doesn't show (command-applied). For the session log (2.7); those events don't depend on
 * tower's held crossings, which only tower's answers do.
 */
export function answerText(event: SimEvent, context: LogContext): string | null {
  return describe(event, new Set(), context)?.text ?? null;
}

/**
 * A line's kind and text; and `callsign` when it's about another aircraft than the event's. `batch`: the events it came
 * with, where tower's answer to a set asked for together (crossings 4) has its other members' events.
 */
function describe(event: SimEvent, held: ReadonlySet<string>, context: LogContext, batch: readonly SimEvent[] = [event]): { kind: LogKind; text: string; callsign?: string } | null {
  switch (event.type) {
    case 'crossing-approved': {
      // A set is one line, on its first member's event (crossings 4); alone, as before.
      if (event.callsign !== event.group[0]) return null;
      const set = answersOf(event, batch);
      const who = held.has(event.callsign) ? 'TWR callback' : 'TWR';
      const taxiways = new Set(set.map((e) => e.taxiway));
      const at = (taxiway: string | null) => (taxiway === null ? '' : ` at ${taxiway}`);
      const [only] = [...taxiways];
      const names = taxiways.size === 1 ? `${listed(set.map((e) => e.callsign))} cross ${runways(event.designators)}${at(only ?? null)}` : `${listed(set.map((e) => `${e.callsign}${at(e.taxiway)}`))} cross ${runways(event.designators)}`;
      return { kind: 'tower', text: `${who}: ${names} approved` };
    }
    case 'crossing-held':
      if (event.callsign !== event.group[0]) return null;
      return { kind: 'tower', text: `TWR: ${listed(event.group)} hold short of ${runways(event.designators)}, ${event.reason}; will call back` };
    case 'crossing-unable':
      if (event.callsign !== event.group[0]) return null;
      return { kind: 'tower', text: `TWR: ${listed(event.group)} unable crossing: ${event.reason}` };
    case 'crossing-cancelled':
      return { kind: 'tower', text: `TWR: ${event.callsign} crossing ${runways(event.designators)} cancelled: ${event.reason}` };
    case 'unable':
      return { kind: 'unable', text: `${event.callsign} unable (${event.instruction.type}): ${event.reason}` };
    case 'unauthorized-crossing': {
      // Said as it happens (3B.9; playtest B: 7 in the report, none noticed), as a warning.
      if (!context.holdLine) throw new Error('the log has no holdLine to say where it crossed');
      const { runways, taxiway } = context.holdLine(event.holdShort);
      return { kind: 'unable', text: `UNAUTHORIZED CROSSING: ${event.callsign} crossed ${runways.join(' and ')}${taxiway === null ? '' : ` at ${taxiway}`} without tower's approval` };
    }
    case 'ramp-waiting':
      return { kind: 'tower', text: `RAMP: ${event.callsign} waiting for a gate${event.terminal === null ? '' : ` at ${event.terminal}`}` };
    case 'ramp-entrance-closed': {
      const others = event.others.length === 0 ? 'no other entrance has one' : `${event.others.join(', ')} ${event.others.length === 1 ? 'has' : 'have'} one`;
      return { kind: 'tower', text: `RAMP: ${event.callsign} no gate from ${event.entrance} (${others})` };
    }
    case 'ambiguous':
      return {
        kind: 'unable',
        text: `${event.callsign} unable (${event.instruction.type}): which way on ${event.taxiway} at ${event.at}? Give the turn, L:${event.taxiway} or R:${event.taxiway}`,
      };
    case 'not-on-frequency':
      return { kind: 'unable', text: `${event.callsign} is on ${event.controller}'s frequency, not yours: no reply` };
    case 'unknown-callsign':
      return { kind: 'unable', text: `No aircraft ${event.callsign}` };
    case 'holding-short':
      return { kind: 'pilot', text: `${event.callsign} holding short of ${holdingShortOf(event, context)}` };
    case 'arrived':
      return arrivedLine(event, context);
    case 'still-holding-short': {
      // 30 s at its departure hold with no "monitor tower" (2.8).
      if (!context.holdLine) throw new Error('the log has no holdLine to say where a holding-short is');
      const { taxiway } = context.holdLine(event.holdShort);
      return { kind: 'pilot', text: `${event.callsign} still holding short of ${event.runwayEnd}${taxiway === null ? '' : ` at ${taxiway}`}` };
    }
    case 'check-in':
      return { kind: 'pilot', text: `${event.callsign} taxiing on ${event.taxilane}${event.atis === null ? '' : `, information ${event.atis}`}` };
    case 'clear-of-runway':
      return { kind: 'pilot', text: `${event.callsign} clear of ${event.runwayEnd}${event.exit === null ? '' : ` at ${event.exit}`}` };
    case 'arrived-at-gate':
      return { kind: 'info', text: `${event.callsign} arrived at ${context.gateLabel(event.gate)}` };
    case 'session-ended':
      if (!context.endLine) throw new Error('the log has no endLine to say how the session ended');
      return { kind: 'info', text: context.endLine({ tick: event.tick, cause: event.cause }) };
    case 'metering':
      if (!event.on) return { kind: 'info', text: 'RAMP: departures released' };
      return { kind: 'info', text: `RAMP: holding departures at the gate, lines backed up${event.cause === 'player' ? ' (your congestion)' : ''}` };
    // The traffic manager's (3B.5): TMU, as controllers call the Traffic Management Unit.
    case 'ground-stop-issued': {
      if (!context.clock) throw new Error('the log has no clock to say when a ground stop ends');
      const who = event.affected.length === 0 ? '' : ` (${event.affected.join(', ')})`;
      return { kind: 'info', text: `TMU: ground stop ${event.destination} until ${context.clock(event.untilTick)}${who}` };
    }
    case 'ground-stop-lifted':
      return { kind: 'info', text: `TMU: ground stop ${event.destination} lifted` };
    case 'atis-changed':
      return { kind: 'info', text: `ATIS: information ${event.letter} is current` };
    case 'release-changed':
      if (!context.clock) throw new Error('the log has no clock to say a new release time');
      return { kind: 'info', text: `TMU: ${event.callsign} new release ${context.clock(event.newReleaseTick)}` };
    case 'release-missed': {
      if (!context.clock) throw new Error('the log has no clock to say a new release time');
      return { kind: 'info', text: `${event.callsign} missed its release window${event.yours ? ' (yours)' : ''}: new release ${context.clock(event.newReleaseTick)}` };
    }
    case 'tow-called':
      return { kind: 'info', text: `${event.callsign}: tug called, here in about ${Math.round((event.dueTick - event.tick) / context.tickHz / 60)} min` };
    case 'tow-cancelled':
      return { kind: 'info', text: `${event.callsign}: tug called off` };
    case 'tow-refused':
      return { kind: 'unable', text: `${event.callsign}: no tug: ${event.reason}` };
    case 'tow-started':
      return { kind: 'info', text: `${event.callsign}: tug attached, towing back clear of ${event.junction}` };
    case 'tow-finished':
      return { kind: 'info', text: `${event.callsign} towed clear of ${event.junction}, tug gone: waiting for instructions` };
    case 'gridlock':
      if (!context.gridlockLine) throw new Error('the log has no gridlockLine to say what jammed');
      return { kind: 'info', text: context.gridlockLine(event.gridlock) };
    case 'warm-start-short':
      // Warm start (3A.10) couldn't park its steady-state number there: the terminal's gates were full.
      return { kind: 'info', text: `${event.terminal} opens with its gates full: ${event.parked} aircraft parked of the ${event.wanted} its traffic would hold` };
    case 'turnaround':
      // The departure is the aircraft on the map now.
      return { kind: 'info', callsign: event.newCallsign, text: `${event.callsign} turned around at ${context.gateLabel(event.gate)}: departs as ${event.newCallsign}` };
    case 'towed-to-hangar':
      return { kind: 'info', text: `${event.callsign} towed from ${context.gateLabel(event.gate)} to a hangar` };
    case 'took-off':
      return { kind: 'info', text: `${event.callsign} took off ${event.runwayEnd}` };
    case 'go-around':
      return { kind: 'info', text: `${event.callsign} going around ${event.runwayEnd}: ${event.reason}` };
    case 'exit-priorities':
      return { kind: 'info', text: `Tower exits ${event.runwayEnd}${event.exits.length === 0 ? ' cleared' : `: ${event.exits.join(' ')}`}` };
    case 'exit-priorities-unable':
      return { kind: 'unable', text: `Tower exits ${event.runwayEnd} unable: ${event.reason}` };
    // Bookkeeping, or shown on the map: command-applied, arrived at a pad, penalty box,
    // hardstand or hangar, entered- and
    // crossed-runway, stopped-for-traffic, crossing-requested (the app echoes the player's own
    // input), tower-accepted, lining-up, takeoff-roll, departed, landed, pushback,
    // ramp-accepted, say-again-callsign.
    default:
      return null;
  }
}

/**
 * At the end of a taxi: at a runway's departure line, the pilot is holding short of the runway
 * there, waiting for "monitor tower" (Q, cycle 10: log holding short); at a ramp entrance,
 * waiting for "monitor ramp". Elsewhere (a pad, the penalty box, a hardstand, a hangar) no line.
 */
function arrivedLine(event: Extract<SimEvent, { type: 'arrived' }>, context: LogContext): { kind: LogKind; text: string } | null {
  const to = event.destination;
  if (to.kind === 'runway') {
    if (!context.holdLine) throw new Error('the log has no holdLine to say where a holding-short is');
    const line = context.holdLine(to.holdShort);
    return { kind: 'pilot', text: `${event.callsign} holding short of ${to.runwayEnd}${line.taxiway === null ? '' : ` at ${line.taxiway}`}` };
  }
  if (to.kind === 'ramp') {
    if (!context.entranceName) throw new Error('the log has no entranceName to say which ramp entrance');
    return { kind: 'pilot', text: `${event.callsign} at the ${to.terminal} ramp entrance ${context.entranceName(to.rampHandoff)}` };
  }
  if (to.kind === 'limit') {
    // At an open taxi's limit (3D.4), as its pilot reports it.
    if (to.target.kind === 'taxiway') return { kind: 'pilot', text: `${event.callsign} holding short of ${to.target.name}` };
    if (to.stop.holdShort === null) return { kind: 'pilot', text: `${event.callsign} holding short of ${to.target.name}` };
    if (!context.holdLine) throw new Error('the log has no holdLine to say where a holding-short is');
    const line = context.holdLine(to.stop.holdShort);
    return { kind: 'pilot', text: `${event.callsign} holding short of ${to.target.name}${line.taxiway === null ? '' : ` at ${line.taxiway}`}` };
  }
  return null;
}

/** What a holding-short is short of: a runway hold line ("31L at KE"), or the clearance's taxiway ("B"). */
function holdingShortOf(event: Extract<SimEvent, { type: 'holding-short' }>, context: LogContext): string {
  if (event.target?.kind === 'taxiway') return event.target.name;
  if (event.holdShort === null) {
    // A clearance's runway hold-short is at a hold line; one without is a sim bug.
    throw new Error(`${event.callsign}: holding short at ${event.node} of neither a hold line nor a taxiway`);
  }
  if (!context.holdLine) throw new Error('the log has no holdLine to say where a holding-short is');
  const line = context.holdLine(event.holdShort);
  return `${runways(line.runways)}${line.taxiway === null ? '' : ` at ${line.taxiway}`}`;
}

function runways(designators: readonly string[]): string {
  return designators.join(' and ');
}

/** "DAL4", "DAL4 and UAL5", "DAL4, UAL5 and JBU7". */
function listed(names: readonly string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Tower's approvals answering one set (crossings 4), from the batch `event` came in: one per member, in the set's order. */
function answersOf(event: Extract<SimEvent, { type: 'crossing-approved' }>, batch: readonly SimEvent[]): Extract<SimEvent, { type: 'crossing-approved' }>[] {
  const key = event.group.join(' ');
  const set = batch.filter((e): e is typeof event => e.type === 'crossing-approved' && e.tick === event.tick && e.group.join(' ') === key);
  if (set.length !== event.group.length) throw new Error(`log: ${event.callsign}'s crossing approval came without the rest of its set (${key})`);
  return set;
}

/** Sim time since the start: "12:04" (m:ss), "1:02:03" from the first hour on. */
export function formatSimTime(seconds: number): string {
  const whole = Math.floor(seconds);
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
