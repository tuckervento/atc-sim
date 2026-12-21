// A playing session in the browser (PLAN 1.13), without the DOM: the sim with its traffic, run
// in real time by the fixed-step clock, drawn between ticks, its events turned into log lines.
// The page (ui.ts, main.ts) calls `advance` once per animation frame and draws `drawnAircraft`.

import { configurationIdOf, edgePolyline, indexAirport, type AirportIndex } from '../../airport/graph.ts';
import type { Airport, Point } from '../../airport/types.ts';
import { applyCommand, createSim, drainEvents, getSession, getUnauthorizedCrossings, listAircraft, needsPlayer, step, TICK_HZ, TICK_S, type Sim, type SimEvent, type WarmStart } from '../../sim/sim.ts';
import type { Command } from '../../sim/commands.ts';
import { METER_PER_END, type OutPerEnd } from '../../sim/metering.ts';
import type { MissedWindows } from '../../sim/release.ts';
import { parseTerse, type ParseError } from '../../sim/terse.ts';
import type { Interpretation, NotUnderstood } from '../../voice/answer.ts';
import type { Reply } from '../../voice/radio.ts';
import { fromAircraftView, type MapAircraft } from '../map/aircraft.ts';
import { advanceClock, initialClock, NO_PACE, notePace, type ClockControls, type ClockState, type Pace } from './clock.ts';
import { NO_COUNTERS, type Counters } from './counters.ts';
import { destinationOf } from './destination.ts';
import { formatSimTime, initialLog, logEvents, logShows, type LogDetail, type LogContext, type LogLine, type LogState } from './event-log.ts';
import { interpolateAircraft } from './interpolate.ts';
import { gridlockLine, sessionEnd, type EndContext, type SessionEndText } from './session-end.ts';
import { MISTAKE_CHANCE, type ErrorRate } from './params.ts';
import { DEFAULT_LEVEL, levelRates, levelTraffic, levelTurnaround, peakTrafficOf, RELEASE_LATE_S, RELEASE_SHARE, trafficManagerFor, warmStartTerminals, type SkippedTerminal, type Traffic, type TrafficLevel } from './traffic.ts';
import { logAired, logSpoken, logTyped, notUnderstoodText, type RadioLogEntry } from './radio-log.ts';
import { understand, type Understood } from './understood.ts';
import { SESSION_START_MIN, timeOfDay } from './time-of-day.ts';

/**
 * Catch-up limit. At 8× and 60 frames a second a frame needs one or two ticks; 8 keeps 8× down to
 * 10 frames a second. Slower than that, the ticks past it are dropped: the game runs slower than
 * the speed picked, and the status bar says so (status-bar.ts `speedText`).
 */
export const MAX_TICKS_PER_FRAME = 8;

export interface SessionOptions {
  seed: number;
  /** The live counters' source (counters.ts): the app passes scoreCounters(). Default NO_COUNTERS (placeholders). */
  counters?: Counters;
  /** The radio (voice.ts, Phase 2 PLAN 2.5): hears every event. Default none: the game is silent. */
  radio?: SessionRadio;
  /**
   * Open the session at the first pilot call to ground (P.8): the sim runs unseen until the first
   * `check-in` or `clear-of-runway`, and the session opens on that tick, its log lines in
   * `openingLines` and only that call told to the radio. Default off. With no live traffic, no
   * call can come, so it opens at 0:00 as without this. Throws if no call comes within
   * FIRST_CALL_LIMIT_S sim seconds.
   */
  startAtFirstCall?: boolean;
  /** The traffic level, a fraction of the configuration's peak in the data (3A.3). Default DEFAULT_LEVEL (moderate, Q). */
  level?: TrafficLevel;
  /** How often pilots make mistakes, chosen at setup (3A.4; MISTAKE_CHANCE). ATIS comes with them (Q, 3C.2). Default off: neither. */
  errors?: ErrorRate;
  /** Ground stops, chosen at setup (3B.5; Q: "hard mode"). Default false. */
  groundStops?: boolean;
  /** Handoffs made with nothing said (3B.9): the sim's `autoHandoffs`. Default off. */
  autoHandoffs?: boolean;
  /** What a missed release window costs (release.ts, 3B.11): the sim's `missedWindows`, a dev switch. Default strict. */
  missedWindows?: MissedWindows;
  /** Departures out for each departing runway before ramp holds the rest at their gates (metering.ts, playtest-2026-12-20 4): the sim's `outPerEnd`, a dev switch. Default METER_PER_END. */
  outPerEnd?: OutPerEnd;
  /** How much the event log says (event-log.ts, 3A.25), a dev switch. Default full. */
  logDetail?: LogDetail;
}

/** How long `startAtFirstCall` looks for the first call, sim seconds. */
export const FIRST_CALL_LIMIT_S = 30 * 60;
/** How long an aircraft that crossed a runway without approval stays ringed in red on the map, seconds (3B.9). Mine. */
export const ALERT_S = 30;

/** The events that are a pilot's first, unprompted call to ground (as the soak harness counts first contact). */
const FIRST_CALL_TYPES: ReadonlySet<string> = new Set(['check-in', 'clear-of-runway']);

/** What the radio is told. */
export interface SessionRadio {
  /**
   * The events a command caused at once (applyCommand): its answer. A typed command's answer
   * opens its own reply; a spoken one (2.6) answers into the `reply` opened at key-up, with
   * nothing when the events give no answer.
   */
  transmission(events: readonly SimEvent[], sim: Sim, reply?: Reply): void;
  /** A frame's events: pilots' and tower's own calls. */
  events(events: readonly SimEvent[], sim: Sim): void;
  /**
   * A spoken transmission the game couldn't work out: the pilot's say-again, or their question where
   * the game knows what was missing (review-fixes 2.1), or "station calling Ground".
   */
  notUnderstood(failed: NotUnderstood, sim: Sim, reply: Reply): void;
  /** The radio tells the session each line as it goes on the air (the radio log, 3A.7). */
  onAir(listener: (line: { clip: number; callsign: string | null; text: string }) => void): void;
}

export interface Session {
  readonly airport: Airport;
  readonly sim: Sim;
  readonly seed: number;
  /** The time of day the session opened, minutes after midnight (time-of-day.ts): the status bar's clock and release times are in it (3B.1). */
  readonly startOfDayMin: number;
  /** Pilot mistakes, as chosen at setup (3A.4). */
  readonly errors: ErrorRate;
  /** The tick the session opened: its first call (P.8), or 0. The averages run from it (3A.5). */
  openedTick: number;
  /** The tick the player ended the session (3A.5), or null. */
  endedByPlayer: number | null;
  /** Whether the airport has live traffic (its configuration's peakTraffic), and the terminals left out of it. */
  readonly traffic: { live: boolean; skipped: SkippedTerminal[] };
  readonly counters: Counters;
  readonly radio: SessionRadio | null;
  /** Speed and pause; the page sets them. */
  controls: ClockControls;
  /** The Auto speed (3A.26): the game runs at 1× while a pilot needs the player (`rateOf`). Off at the start; `toggleAuto` turns it on and off. */
  auto: boolean;
  clock: ClockState;
  /** How the last second kept to the speed asked for (clock.ts `achievedRate`); empty while paused. */
  pace: Pace;
  /** Real time played, seconds: every frame's while the game ran, so without pauses, whatever the speed (the report's, playtest-2026-12-20 6). */
  realS: number;
  log: LogState;
  /** How much of it the event log says (3A.25). */
  readonly logDetail: LogDetail;
  readonly logContext: LogContext;
  /** How the session's end is said (session-end.ts): the banner's and the log's. */
  readonly endContext: EndContext;
  /** The aircraft before and after the last tick, and how far the frame is between them. */
  previous: MapAircraft[];
  current: MapAircraft[];
  alpha: number;
  /** Up by one whenever the sim may have changed: a frame that ran ticks, or a command, which applies even while paused (frame.ts). */
  changes: number;
  /** Each spawned flight's terminal, for its label: the sim's view doesn't carry it. */
  readonly terminals: Map<string, string | null>;
  readonly departureEnds: string[];
  /** The log lines for what happened before the session opened (`startAtFirstCall`), oldest first; the page shows them at the start. Empty otherwise. */
  readonly openingLines: LogLine[];
  /** What the game understood the player to say, per aircraft (3A.6, understood.ts): every command path records here. */
  readonly understood: Map<string, Understood>;
  /** The tick each aircraft on ground's frequency called it (`check-in`, `clear-of-runway`), for the strips' order (3A.6). */
  readonly calledAt: Map<string, number>;
  /** Every flight that has called ground, kept after it leaves: what the report's delay per flight is over (playtest-2026-12-20 6). */
  readonly called: Set<string>;
  /** The transcript of ground's frequency (3A.7, radio-log.ts), oldest first. Empty with no radio. */
  readonly radioLog: RadioLogEntry[];
}

export function createSession(airport: Airport, options: SessionOptions): Session {
  const index = indexAirport(airport);
  const peak = peakTrafficOf(airport);
  const terminals = new Map<string, string | null>();
  // The traffic flies only what can leave its terminal (the sim's canDepartFrom). The answer is about
  // the airport, so a sim with no traffic answers it, before the session's own sim exists.
  const empty = createSim(index, { seed: options.seed });
  // A level means the same traffic as in the soak (Q, 3A.3): turnarounds count toward its
  // departures, and arrivals go to terminals by size, for the stands they can take (traffic.ts,
  // levelTraffic; 3A.18). Times at the gate by level, too.
  const rates = peak ? levelRates(peak, options.level ?? DEFAULT_LEVEL) : null;
  const turnaround = levelTurnaround(options.level ?? DEFAULT_LEVEL);
  const level = rates ? levelTraffic(airport, options.seed, rates, empty, turnaround) : null;
  // Warm start (3A.10, Q): the gates already hold the level's steady-state traffic, partway
  // through their turnarounds, so departures run at the level's rate from the start
  // (traffic.ts, warmStartTerminals). The parked ones take the first numbers of the turnarounds'
  // countdown, and the turnarounds count on after them.
  let warmParked = 0;
  const warmStart: WarmStart | undefined =
    level && rates
      ? {
          terminals: warmStartTerminals(level, rates, options.seed),
          callsign: (k, flight) => {
            const callsign = level.turnaroundCallsign(k, { callsign: `warm start ${k}`, airline: flight.airline });
            terminals.set(callsign, flight.terminal);
            warmParked = k + 1;
            return callsign;
          },
        }
      : undefined;
  const traffic: Traffic =
    level
      ? { ...level, turnaroundCallsign: (n, inbound) => level.turnaroundCallsign(n + warmParked, inbound) }
      : {
          arrivals: [],
          departures: [],
          skipped: [],
          // No traffic, so no arrival to turn around.
          turnaroundCallsign: (_, inbound) => {
            throw new Error(`${inbound.callsign}: a turnaround at ${airport.id}, which has no traffic`);
          },
          turnaroundDestination: (_, inbound) => {
            throw new Error(`${inbound.callsign}: a turnaround at ${airport.id}, which has no traffic`);
          },
        };
  // Remember each flight's terminal as the sim asks for it.
  const remembered = <F extends { callsign: string; terminal?: string | null }>(flight: (n: number) => F) => (n: number) => {
    const f = flight(n);
    terminals.set(f.callsign, f.terminal ?? null);
    return f;
  };
  const errors = options.errors ?? 'off';
  const trafficManager = trafficManagerFor(options.level ?? DEFAULT_LEVEL, options.groundStops ?? false);
  const sim = createSim(index, {
    seed: options.seed,
    arrivals: traffic.arrivals.map((s) => ({ ...s, flight: remembered(s.flight) })),
    departures: traffic.departures.map((s) => ({ ...s, flight: remembered(s.flight) })),
    ...(warmStart ? { warmStart } : {}),
    // A parked arrival that departs again (ramp.ts, "Turnarounds") gets its new flight number
    // from the traffic, and keeps its terminal.
    turnaround: {
      ...turnaround,
      callsign: (n, inbound) => {
        const callsign = traffic.turnaroundCallsign(n, inbound);
        terminals.set(callsign, terminals.get(inbound.callsign) ?? null);
        return callsign;
      },
      destination: (n, inbound) => traffic.turnaroundDestination(n, inbound),
    },
    // A share of departures get release times at check-in, by level (3B.1).
    releases: { share: RELEASE_SHARE[options.level ?? DEFAULT_LEVEL], lateS: RELEASE_LATE_S },
    // New release times at busy and peak, and ground stops if chosen (3B.5).
    ...(trafficManager ? { trafficManager } : {}),
    autoHandoffs: options.autoHandoffs ?? false,
    missedWindows: options.missedWindows ?? 'strict',
    outPerEnd: options.outPerEnd ?? METER_PER_END,
    mistakes: MISTAKE_CHANCE[errors],
    // Q (3C.2): "ATIS only being enabled if pilot mistakes are not disabled": an old letter is one of them.
    atis: errors !== 'off',
  });
  const configId = configurationIdOf(airport);
  const config = airport.configurations.find((c) => c.id === configId);
  const runwayName = runwayNamer(airport, config?.runways.map((r) => r.end) ?? []);
  const endContext: EndContext = { tickHz: TICK_HZ, runwayName, nearestTaxiway: nearestTaxiwayFinder(index) };
  const session: Session = {
    airport,
    sim,
    seed: options.seed,
    startOfDayMin: SESSION_START_MIN,
    errors,
    openedTick: 0,
    endedByPlayer: null,
    traffic: { live: peak !== null, skipped: traffic.skipped },
    counters: options.counters ?? NO_COUNTERS,
    radio: options.radio ?? null,
    controls: { speed: 1, paused: false },
    auto: false,
    clock: initialClock(),
    pace: NO_PACE,
    realS: 0,
    log: initialLog(),
    logDetail: options.logDetail ?? 'full',
    logContext: { tickHz: TICK_HZ, gateLabel: gateLabeler(airport), holdLine: holdLineLabeler(airport, runwayName), entranceName: entranceNamer(airport), clock: (tick) => timeOfDay(SESSION_START_MIN, tick), endLine: (ended) => sessionEnd(ended, endContext).log, gridlockLine: (g) => gridlockLine(g, endContext) },
    endContext,
    previous: [],
    current: [],
    alpha: 0,
    changes: 0,
    terminals,
    openingLines: [],
    understood: new Map(),
    calledAt: new Map(),
    called: new Set(),
    radioLog: [],
    departureEnds: (config?.runways ?? []).filter((r) => r.roles.includes('departures')).map((r) => r.end),
  };
  // The counters see the sim from the start, before its first events.
  session.counters.observe([], sim);
  // Lines on the air into the radio log, from the opening call on.
  session.radio?.onAir((line) => logAired(session.radioLog, session.sim.world.tick, line));
  // Only where a call can come: with no live traffic none would, and the session opens at 0:00
  // with its "no live traffic" line (3A.4; since P.8 it threw, and the page stayed blank).
  if (options.startAtFirstCall === true && session.traffic.live) {
    const call = runToFirstCall(session);
    session.radio?.events([call], sim);
  }
  session.openedTick = sim.world.tick;
  session.counters.opened(session.openedTick);
  session.current = snapshot(session);
  session.previous = session.current;
  return session;
}

/**
 * Steps the sim a tick at a time until a tick's events include the first call to ground, draining
 * each tick's events into the log and counters as `drain` does (but not to the radio), the lines
 * into `openingLines`. Returns the call. Throws if none comes within FIRST_CALL_LIMIT_S.
 */
function runToFirstCall(session: Session): SimEvent {
  const limit = FIRST_CALL_LIMIT_S * TICK_HZ;
  for (let i = 0; i < limit; i++) {
    step(session.sim, 1);
    const { events, lines } = drain(session);
    session.openingLines.push(...lines);
    const call = events.find((e) => FIRST_CALL_TYPES.has(e.type));
    if (call) return call;
  }
  throw new Error(`seed ${session.seed}: no call to ground within ${FIRST_CALL_LIMIT_S / 60} sim minutes at ${session.airport.id}`);
}

/**
 * How fast the game runs now: the speed picked; or with Auto on (3A.26), 1× while any pilot needs the
 * player, `slowedFor` them, the longest wait first. Empty when nothing is slowed.
 */
export function rateOf(session: Session): { rate: number; slowedFor: string[] } {
  const { speed } = session.controls;
  const slowedFor = session.auto && speed > 1 ? needsPlayer(session.sim) : [];
  return { rate: slowedFor.length > 0 ? 1 : speed, slowedFor };
}

/** The Auto speed on or off (3A.26): the button and A. Nothing once the session's over. */
export function toggleAuto(session: Session): void {
  if (sessionOutcome(session) !== null) return;
  session.auto = !session.auto;
}

/**
 * One animation frame, `realDtS` seconds after the last: runs the ticks due, and returns the log
 * lines for what happened in them.
 */
export function advance(session: Session, realDtS: number): LogLine[] {
  // Ended by the player (3A.5): stopped for good, whatever the controls say.
  if (session.endedByPlayer !== null) return [];
  if (!session.controls.paused && getSession(session.sim).state === 'running') session.realS += realDtS;
  const { rate } = rateOf(session);
  const due = advanceClock(session.clock, realDtS, { ...session.controls, speed: rate }, { tickS: TICK_S, maxTicksPerFrame: MAX_TICKS_PER_FRAME });
  session.clock = due.state;
  session.pace = session.controls.paused ? NO_PACE : notePace(session.pace, rate, { dtS: realDtS, dropped: due.dropped });
  session.alpha = due.alpha;
  if (due.ticks > 0) {
    if (due.ticks === 1) {
      // The state before the only tick is the one after the last frame's. A command since may have
      // changed what `current` says of an aircraft, but not where it is, all that's read of `previous`.
      session.previous = session.current;
    } else {
      step(session.sim, due.ticks - 1);
      session.previous = snapshot(session);
    }
    step(session.sim, 1);
    session.current = snapshot(session);
    session.changes++;
  }
  const { events, lines } = drain(session);
  if (events.length > 0) session.radio?.events(events, session.sim);
  return lines;
}

/** What the log says at the start: an airport with no live traffic, and terminals left out of it. */
export function startupLines(session: Session): LogLine[] {
  const line = (text: string): LogLine => ({ tick: 0, time: formatSimTime(0), kind: 'info', callsign: null, text });
  if (!session.traffic.live) {
    const config = configurationIdOf(session.airport) ?? 'none';
    return [line(`No live traffic at ${session.airport.id}: the map only. Its data gives configuration ${config} no peak traffic.`)];
  }
  return session.traffic.skipped.map((s) => line(`No traffic at ${s.terminal}: ${s.reason}`));
}

/** `command` as parsed, and `events`, what applying it caused at once, its answer among them (for the session log's typed row, 3A.7). */
export type SubmitResult = { ok: true; lines: LogLine[]; command: Command; events: SimEvent[] } | { ok: false; error: ParseError };

/**
 * The dev console's Enter: parses `input` (terse syntax, parseTerse) and applies it now
 * (applyCommand). Returns the player's line, echoed as typed, and the lines for what it caused at
 * once (e.g. "unable"); or parseTerse's error, with nothing applied.
 */
/** The callsign a typed line is shown under: none for tower's exit priorities; the first of several asked for together (crossings 4). */
function callsignOf(command: Command): string | null {
  if (command.type === 'exit-priorities') return null;
  return command.type === 'crossing-request' ? (command.callsigns[0] ?? null) : command.callsign;
}

export function submit(session: Session, input: string): SubmitResult {
  const text = input.trim();
  const parsed = parseTerse(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const tick = session.sim.world.tick;
  const echo: LogLine = { tick, time: formatSimTime(tick / TICK_HZ), kind: 'player', callsign: callsignOf(parsed.command), text };
  // On ground's frequency, before the radio hears the answer: its readback may air at once (3A.7).
  if (parsed.command.type === 'transmission') logTyped(session.radioLog, tick, parsed.command.callsign, text);
  command(session, parsed.command);
  const { events, lines } = drain(session);
  noteUnderstood(session, parsed.command, events);
  if (events.length > 0) session.radio?.transmission(events, session.sim);
  return { ok: true, lines: [...(echoed(session, parsed.command) ? [echo] : []), ...lines], command: parsed.command, events };
}

/**
 * Whether the event log echoes the player's command: on quiet (3A.25), only one that isn't to a
 * pilot (a crossing request, a tug, exit priorities), as the radio log doesn't have those.
 */
function echoed(session: Session, command: Command): boolean {
  return session.logDetail === 'full' || command.type !== 'transmission';
}

/**
 * A spoken transmission (Phase 2 PLAN, 2.6): what was heard and what the game made of it. An
 * understood command is applied now, as the console's are; its answer, or the say-again for one
 * not understood, goes into `reply`, the slot opened when the player let go of the key. Returns
 * the heard-text line ("“…” → WJA3571 taxi 31L via G", or "→ not understood", with what was
 * missing where the game knows: radio-log.ts `notUnderstoodText`) and what applying
 * caused, with the events it caused (none when not understood) for the session log (2.7).
 * `heard` null: speech-to-text failed. Needs the session's radio: it's the voice path.
 */
export function applyHeard(session: Session, heard: string | null, interpretation: Interpretation, reply: Reply): { lines: LogLine[]; events: SimEvent[] } {
  const radio = session.radio;
  if (radio === null) throw new Error('a spoken transmission in a session with no radio');
  const tick = session.sim.world.tick;
  const said = `${heard === null ? '(nothing heard)' : `“${heard}”`} → ${interpretation.ok ? interpretation.terse : notUnderstoodText(interpretation)}`;
  const echo: LogLine = { tick, time: formatSimTime(tick / TICK_HZ), kind: 'player', callsign: interpretation.ok ? interpretation.command.callsign : interpretation.callsign, text: said };
  // Always on the frequency, so always in the radio log (logSpoken): quiet leaves it to that.
  const shown = session.logDetail === 'full' ? [echo] : [];
  logSpoken(session.radioLog, tick, heard, interpretation);
  if (!interpretation.ok) {
    radio.notUnderstood(interpretation, session.sim, reply);
    return { lines: shown, events: [] };
  }
  command(session, interpretation.command);
  const { events, lines } = drain(session);
  noteUnderstood(session, interpretation.command, events);
  radio.transmission(events, session.sim, reply);
  return { lines: [...shown, ...lines], events };
}

/**
 * The R key (PRD §4.5): asks tower for the next runway crossing on each of `callsigns`' routes, together (crossings 4:
 * the player's selection, in the order selected), as the terse `request-crossing`. Tower answers after a beat, in a
 * later frame's lines.
 */
export function requestCrossing(session: Session, ...callsigns: string[]): LogLine[] {
  if (callsigns.length === 0) throw new Error('request-crossing for no aircraft');
  const result = submit(session, `${callsigns.join(' ')} request-crossing`);
  // The callsigns come from the map, so they always parse; a failure here is a bug.
  if (!result.ok) throw new Error(`request-crossing for "${callsigns.join(' ')}" didn't parse: ${result.error.message}`);
  return result.lines;
}

/**
 * The T key (3A.8, PRD §8.7): calls a tug for `callsign`, as the terse `tow`. Its answer (called,
 * or refused with why) is in the lines now; the tow itself comes in later frames'.
 */
export function callTug(session: Session, callsign: string): LogLine[] {
  const result = submit(session, `${callsign} tow`);
  // The callsign comes from the map, so it always parses; a failure here is a bug.
  if (!result.ok) throw new Error(`tow for "${callsign}" didn't parse: ${result.error.message}`);
  return result.lines;
}

/** How the session ended (3A.5): by the player, or by a collision (with the banner's text); null while it runs. A gridlock doesn't end it (3A.8). */
export type SessionOutcome = { by: 'player'; tick: number } | { by: 'collision'; tick: number; text: SessionEndText };

/** The player ends the session (3A.5, "End session"): the clock stops for good, and the report follows. */
export function endByPlayer(session: Session): void {
  if (session.endedByPlayer !== null || getSession(session.sim).state === 'ended') return;
  session.endedByPlayer = session.sim.world.tick;
  session.controls.paused = true;
}

export function sessionOutcome(session: Session): SessionOutcome | null {
  if (session.endedByPlayer !== null) return { by: 'player', tick: session.endedByPlayer };
  const state = getSession(session.sim);
  if (state.state !== 'ended') return null;
  return { by: state.cause.kind, tick: state.tick, text: sessionEnd(state, session.endContext) };
}

export function endedText(session: Session): SessionEndText | null {
  const state = getSession(session.sim);
  return state.state === 'ended' ? sessionEnd(state, session.endContext) : null;
}

/** The aircraft as this frame draws them, between the last two ticks. */
export function drawnAircraft(session: Session): MapAircraft[] {
  return interpolateAircraft(session.previous, session.current, session.alpha);
}

/** Applies the player's command to the sim, typed or spoken: the one way in, so `changes` counts them all. */
function command(session: Session, given: Command): void {
  applyCommand(session.sim, given);
  session.changes++;
}

/** Records what the game understood from `command` (3A.6), given the events applying it caused. */
function noteUnderstood(session: Session, command: Command, events: readonly SimEvent[]): void {
  if (command.type !== 'transmission' || command.callsign === null) return;
  const next = understand(session.understood.get(command.callsign), command, events);
  if (next !== undefined) session.understood.set(command.callsign, next);
}

/**
 * Keeps the strips' records (3A.6) to the aircraft on ground's frequency: a first call notes its
 * tick; an aircraft gone from the sim, or taken by tower or ramp, loses its records.
 * `called` keeps every flight that called, for the report.
 */
function noteFrequency(session: Session, events: readonly SimEvent[]): void {
  for (const e of events) {
    if (e.callsign === null || !FIRST_CALL_TYPES.has(e.type)) continue;
    session.calledAt.set(e.callsign, e.tick);
    session.called.add(e.callsign);
  }
  // Read only, as the soak reads it (soak/run.ts): views of every aircraft each drain would be waste.
  const ground = new Set(session.sim.world.aircraft.filter((a) => a.controller === 'ground').map((a) => a.callsign));
  for (const records of [session.understood, session.calledAt]) {
    for (const callsign of records.keys()) if (!ground.has(callsign)) records.delete(callsign);
  }
}

/** The events since the last drain, told to the counters, and their log lines. The caller tells the radio. */
function drain(session: Session): { events: SimEvent[]; lines: LogLine[] } {
  const events = drainEvents(session.sim);
  if (events.length === 0) return { events, lines: [] };
  session.counters.observe(events, session.sim);
  noteFrequency(session, events);
  const { state, lines } = logEvents(session.log, events.filter((e) => logShows(session.logDetail, e)), session.logContext);
  session.log = state;
  return { events, lines };
}

function snapshot(session: Session): MapAircraft[] {
  // Read only, as noteFrequency reads it: the tugs coming or towing (3A.8).
  const tugs = new Map(session.sim.world.tows.map((t) => [t.callsign, t.phase]));
  // Crossed a runway without approval in the last ALERT_S (3B.9).
  const since = session.sim.world.tick - ALERT_S * TICK_HZ;
  const alerts = new Set(getUnauthorizedCrossings(session.sim).filter((c) => c.tick > since).map((c) => c.callsign));
  return listAircraft(session.sim).map((view) =>
    fromAircraftView(view, {
      destination: destinationOf(view, { terminal: session.terminals.get(view.callsign) ?? null, departureEnds: session.departureEnds }),
      delayed: view.cantGo,
      tug: tugs.get(view.callsign) ?? null,
      alert: alerts.has(view.callsign),
    }),
  );
}

/**
 * A hold line as the pilot says it: its runways the way tower says them (tower.ts: the end in use
 * in the configuration, else the first end), and the name of its edge toward the runway, the
 * taxiway it's on. Throws for an unknown id: the sim named a hold line the airport doesn't have.
 */
function holdLineLabeler(airport: Airport, runwayName: (id: string) => string): NonNullable<LogContext['holdLine']> {
  const edges = new Map(airport.edges.map((e) => [e.id, e]));
  return (id) => {
    const hold = airport.holdShorts.find((h) => h.id === id);
    if (!hold) throw new Error(`no hold line ${id} at ${airport.id}`);
    return { runways: hold.runways.map(runwayName), taxiway: edges.get(hold.towardEdge)?.name ?? null };
  };
}

/** A ramp entrance's name ("KG"). Throws for an unknown id. */
function entranceNamer(airport: Airport): (id: string) => string {
  const names = new Map(airport.rampHandoffs.map((h) => [h.id, h.name]));
  return (id) => {
    const name = names.get(id);
    if (name === undefined) throw new Error(`no ramp entrance ${id} at ${airport.id}`);
    return name;
  };
}

/** A runway id as tower says it (tower.ts): its end in use in the configuration, else its first end. Throws for an unknown id. */
function runwayNamer(airport: Airport, endsInUse: readonly string[]): (id: string) => string {
  const said = new Map(airport.runways.map((r) => [r.id, r.ends.find((e) => endsInUse.includes(e.designator))?.designator ?? r.ends[0].designator]));
  return (id) => {
    const name = said.get(id);
    if (name === undefined) throw new Error(`no runway ${id} at ${airport.id}`);
    return name;
  };
}

/** How far a named taxiway or lane may be from a place to name it, meters. Mine: about two aircraft lengths. */
const NEAR_M = 150;

/** The nearest named taxiway or ramp lane to a point, within NEAR_M; null if none. Runways name themselves (a cause's `runways`). */
function nearestTaxiwayFinder(index: AirportIndex): (p: Point) => string | null {
  const named = index.airport.edges
    .filter((e) => (e.kind === 'taxiway' || e.kind === 'rampLane') && e.name !== undefined)
    .map((e) => ({ name: e.name ?? '', line: edgePolyline(index, e) }));
  return (p) => {
    let best: { name: string; d: number } | null = null;
    for (const { name, line } of named) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        if (!a || !b) continue;
        const d = distanceToSegment(p, a, b);
        if (d <= NEAR_M && (best === null || d < best.d)) best = { name, d };
      }
    }
    return best?.name ?? null;
  };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** "T4 gate B25" for a gate id. Throws for an unknown id: the sim named a gate the airport doesn't have. */
function gateLabeler(airport: Airport): (gateId: string) => string {
  const gates = new Map(airport.gates.map((g) => [g.id, `${g.terminal} gate ${g.name}`]));
  return (id) => {
    const label = gates.get(id);
    if (label === undefined) throw new Error(`no gate ${id} at ${airport.id}`);
    return label;
  };
}
