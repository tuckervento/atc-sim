// A soak session (PLAN 1.14): the airport at `rates` (traffic.ts), played by the test bot
// (sim/test/bot.ts) and watched by the harness (sim/test/harness.ts), for `minutes` of sim time.
// Each tick: step, drain the events, let the harness see them, let the bot answer them. It stops
// at the first failure (the session ending, a lost or stuck aircraft, an unauthorized crossing,
// or the bot throwing) and says what and when, so a failure is found where it starts.

import { indexAirport } from '../../airport/graph.ts';
import type { Airport } from '../../airport/types.ts';
import { createSim, drainEvents, step, TICK_HZ, type Session, type Sim } from '../../sim/sim.ts';
import { createBot, type BotStats } from '../../sim/test/bot.ts';
import { configuredExits, flowRules, type FlowSpec } from '../../sim/test/flows.ts';
import { createHarness, DEFAULT_BOUNDS, type HarnessReport, type StuckBounds } from '../../sim/test/harness.ts';
import { soakTraffic, type SoakRates } from './traffic.ts';

export interface RunOptions {
  airport: Airport;
  seed: number;
  minutes: number;
  rates: SoakRates;
  /** The bot's one-way flows; null: none. */
  flows: FlowSpec | null;
  bounds?: StuckBounds;
}

/** A handoff the bot gave (to tower with a departure's taxi, to ramp with an arrival's), and the tick it was scored: took off, or at its gate. */
export interface Handoff {
  callsign: string;
  to: 'tower' | 'ramp';
  tick: number;
  scoredTick: number | null;
}

export interface RunResult {
  seed: number;
  /** Sim minutes played (less than asked if it stopped at a failure). */
  minutes: number;
  session: Session;
  report: HarnessReport;
  bot: BotStats;
  tookOffBy: Record<string, number>;
  landedBy: Record<string, number>;
  goArounds: number;
  /** Each aircraft's first handoff to tower or ramp, in order. */
  handoffs: Handoff[];
  /** Seconds from each crossing request to its approval, by runway end crossed. */
  crossingWaitsS: Record<string, number[]>;
  /** What stopped it early, or null. */
  failure: string | null;
  wallS: number;
  /** The sim, as it was at the end, for a closer look. */
  sim: Sim;
}

/** How often the harness's report is checked for lost and stuck aircraft, ticks. */
const CHECK_EVERY = 10;

export function runSession(options: RunOptions): RunResult {
  const started = Date.now();
  const index = indexAirport(options.airport);
  const traffic = soakTraffic(options.airport, options.seed, options.rates, createSim(index, { seed: options.seed }));
  const sim = createSim(index, { seed: options.seed, arrivals: traffic.arrivals, departures: traffic.departures, turnaround: traffic.turnaround });
  const flows = options.flows === null ? null : flowRules(index, options.flows, configuredExits(index));
  const bot = createBot(sim, { flows });
  const harness = createHarness(sim, options.bounds ?? DEFAULT_BOUNDS);
  const tookOffBy: Record<string, number> = {};
  const landedBy: Record<string, number> = {};
  let goArounds = 0;
  const handoffs = new Map<string, Handoff>();
  const asked = new Map<string, number>();
  const crossingWaitsS: Record<string, number[]> = {};
  let failure: string | null = null;
  const ticks = Math.round(options.minutes * 60 * TICK_HZ);
  for (let t = 0; t < ticks && failure === null; t++) {
    step(sim, 1);
    const events = drainEvents(sim);
    for (const e of events) {
      if (e.type === 'took-off') tookOffBy[e.runwayEnd] = (tookOffBy[e.runwayEnd] ?? 0) + 1;
      if (e.type === 'landed') landedBy[e.runwayEnd] = (landedBy[e.runwayEnd] ?? 0) + 1;
      if (e.type === 'go-around') goArounds += 1;
      if (e.type === 'command-applied' && e.instruction.type === 'handoff' && (e.instruction.facility === 'tower' || e.instruction.facility === 'ramp') && !handoffs.has(e.callsign)) {
        handoffs.set(e.callsign, { callsign: e.callsign, to: e.instruction.facility, tick: e.tick, scoredTick: null });
      }
      const handoff = e.callsign === null ? undefined : handoffs.get(e.callsign);
      if (handoff && handoff.scoredTick === null && ((handoff.to === 'tower' && e.type === 'took-off') || (handoff.to === 'ramp' && e.type === 'arrived-at-gate'))) handoff.scoredTick = e.tick;
      if (e.type === 'crossing-requested' && !asked.has(e.callsign)) asked.set(e.callsign, e.tick);
      if (e.type === 'crossing-approved') {
        const since = asked.get(e.callsign);
        if (since !== undefined) {
          for (const d of e.designators) (crossingWaitsS[d] ??= []).push((e.tick - since) / TICK_HZ);
          asked.delete(e.callsign);
        }
      }
    }
    harness.observe(events);
    try {
      bot.step(events);
    } catch (e) {
      failure = `bot: ${e instanceof Error ? e.message : String(e)}`;
      break;
    }
    if (sim.world.session.state !== 'running') failure = `session ended at tick ${sim.world.tick}`;
    else if (t % CHECK_EVERY === 0) failure = firstFailure(harness.report());
  }
  failure ??= firstFailure(harness.report());
  return {
    seed: options.seed,
    minutes: sim.world.tick / TICK_HZ / 60,
    session: sim.world.session,
    report: harness.report(),
    bot: bot.stats,
    tookOffBy,
    landedBy,
    goArounds,
    handoffs: [...handoffs.values()],
    crossingWaitsS,
    failure,
    wallS: (Date.now() - started) / 1000,
    sim,
  };
}

function firstFailure(r: HarnessReport): string | null {
  const [problem] = r.problems;
  if (problem !== undefined) return problem;
  const [lost] = r.lost;
  if (lost) return `lost: ${lost.callsign} at tick ${lost.tick}`;
  const [stuck] = r.stuck;
  if (stuck) return `stuck: ${stuck.callsign}, ${stuck.bound}, since tick ${stuck.since} (passed at ${stuck.tick}): ${stuck.state}`;
  return null;
}
