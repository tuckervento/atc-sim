// removeAircraft leaves nothing behind, whatever the aircraft was doing (1.14 zap, Q 2026-11-21:
// the soak removes a stuck aircraft and plays on, so the world after must be one the sim can carry
// on from, with no phantom waits). The score, the unauthorized crossings and the delays (3B.6) are
// history: they keep the callsign, rightly.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { peakRates, soakTraffic } from '../web/soak/traffic.ts';
import { addAircraft, applyCommand, createSim, drainEvents, removeAircraft, step, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';
import { createBot } from './test/bot.ts';
import { configuredExits, flowRules } from './test/flows.ts';
import { KJFK_FLOWS } from './test/kjfk-flows.ts';

const AIRPORT = loadAirport(kjfkBase, kjfkOverrides);
const KJFK = indexAirport(AIRPORT);
/** The 31s' peak, from KJFK's data (3A.3). */
const PEAK = peakRates(AIRPORT);

function say(sim: Sim, text: string): void {
  const parsed = parseTerse(text);
  if (!parsed.ok) throw new Error(`'${text}' doesn't parse: ${parsed.error.message}`);
  applyCommand(sim, parsed.command);
}

/** Steps until `done`, at most 10 min; throws if it never is. */
function stepUntil(sim: Sim, done: () => boolean): void {
  for (let t = 0; t < 10 * 60 * 10; t++) {
    step(sim, 1);
    if (done()) return;
  }
  throw new Error(`not done in 10 min (tick ${sim.world.tick})`);
}

/** Where `callsign` is still named in the world, outside its history (the score, unauthorized crossings, delays). */
function leftovers(sim: Sim, callsign: string): string[] {
  const { score: _score, rules, ...rest } = sim.world;
  const world = { ...rest, rules: { ...rules, unauthorizedCrossings: null, delays: null } };
  const named = new RegExp(`(^|[^A-Z0-9])${callsign}([^A-Z0-9]|$)`);
  return Object.entries(world).flatMap(([key, value]) => {
    const text = JSON.stringify(value) ?? '';
    return named.test(text) ? [key] : [];
  });
}

/**
 * Each phase and how to find an aircraft in it. Three are rare in this run, so they're set up on their own (below): `called`
 * (ramp almost always takes an arrival in the tick it gives it a gate), waiting with no gate, and a crossing asked for (in the
 * 31s most crossings are of 4L/22R, which is ground's since crossings 3: none asks tower in this run's 40 min).
 */
const PHASES: Record<string, (sim: Sim) => string | undefined> = {
  'ground, taxiing': (sim) => sim.world.aircraft.find((a) => a.controller === 'ground' && a.status === 'taxiing' && a.v > 0)?.callsign,
  "ramp's, taxiing in": (sim) => sim.world.ramp.aircraft.find((r) => r.phase === 'taxi-in')?.callsign,
  'at its gate, departing': (sim) => sim.world.ramp.aircraft.find((r) => r.phase === 'at-gate' || r.phase === 'ready')?.callsign,
  "ramp's, pushing back": (sim) => sim.world.ramp.aircraft.find((r) => r.phase === 'pushback')?.callsign,
  "ramp's, taxiing out": (sim) => sim.world.ramp.aircraft.find((r) => r.phase === 'taxi-out')?.callsign,
  'parked, an arrival': (sim) => sim.world.ramp.aircraft.find((r) => r.phase === 'parked')?.callsign,
  "tower's departure, lined up": (sim) => sim.world.tower.departures.find((d) => d.linedUpTick !== null)?.callsign,
  "tower's arrival, its exit guarded": (sim) => sim.world.tower.exitGuards[0]?.callsign,
};

describe('removeAircraft (1.14 zap)', () => {
  it("one that can't go yet, trapped in its line (3B.6): off both lists at once", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'g744203522' } });
    sim.world.rules.cantGo = ['DAL1'];
    sim.world.rules.trapped = ['DAL1'];
    removeAircraft(sim, 'DAL1');
    expect(leftovers(sim, 'DAL1')).toEqual([]);
  });

  it('KJFK soak traffic at 0.75 with the bot: an aircraft removed in each phase leaves nothing behind, the sim and the bot play on, and nothing ends over one removed', () => {
    const load = 0.75;
    const rates = { arrivalsPerHour: Object.fromEntries(Object.entries(PEAK.arrivalsPerHour).map(([k, v]) => [k, v * load])), departuresPerHour: PEAK.departuresPerHour * load };
    const traffic = soakTraffic(AIRPORT, 1, rates, createSim(KJFK, { seed: 1 }));
    const sim = createSim(KJFK, { seed: 1, arrivals: traffic.arrivals, departures: traffic.departures, turnaround: traffic.turnaround });
    const bot = createBot(sim, { flows: flowRules(KJFK, KJFK_FLOWS, configuredExits(KJFK)) });
    const removed: Record<string, { callsign: string; tick: number; left: string[] }> = {};
    const tick = () => {
      step(sim, 1);
      bot.step(drainEvents(sim));
    };
    for (let t = 0; t < 40 * 60 * 10 && Object.keys(removed).length < Object.keys(PHASES).length; t++) {
      tick();
      for (const [phase, find] of Object.entries(PHASES)) {
        if (removed[phase]) continue;
        const callsign = find(sim);
        if (callsign === undefined) continue;
        removeAircraft(sim, callsign);
        bot.forget(callsign);
        removed[phase] = { callsign, tick: sim.world.tick, left: leftovers(sim, callsign) };
        break; // one a tick
      }
    }
    for (let t = 0; t < 60 * 10; t++) tick();
    console.info('removed:', JSON.stringify(removed));
    expect(Object.keys(removed).sort()).toEqual(Object.keys(PHASES).sort());
    for (const [phase, r] of Object.entries(removed)) expect(r.left, `${phase}: ${r.callsign}`).toEqual([]);
    // The removals change where the run goes, and the bot can collide or gridlock in the run they
    // lead to (seed 1: two B77Ws on ground at t8600, 7 min after the last removal; it runs clean
    // without them). That's the bot's. A session ended over an aircraft already removed would be a
    // phantom, the removal's.
    const gone = new Set(Object.values(removed).map((r) => r.callsign));
    const session = sim.world.session;
    if (session.state === 'ended') expect(session.cause.aircraft.map((a) => a.callsign).filter((c) => gone.has(c))).toEqual([]);
  }, 30_000); // about 3 s alone, 5 s in the full suite

  it("an arrival called at a ramp entrance, its gate held, waiting to be taken in behind another (two A320s to T4 via KG) leaves nothing behind", () => {
    const sim = createSim(KJFK, { seed: 1 });
    // KG's stub foot, n9316949012: the second arrives while the first is still on its way in.
    // The session must run throughout: a collision here is the setup's, not the removal's.
    const toKG = (callsign: string) => {
      addAircraft(sim, { callsign, type: 'A320', role: 'arrival', terminal: 'T4', at: { kind: 'node', node: 'n9316949012', arrivedVia: null } });
      say(sim, `${callsign} taxi ramp via KG, monitor ramp`);
    };
    toKG('DAL1');
    stepUntil(sim, () => sim.world.ramp.aircraft.some((r) => r.callsign === 'DAL1' && r.phase === 'taxi-in'));
    step(sim, 150); // clear of the foot: under 120 ticks the second is added onto the first
    toKG('DAL2');
    stepUntil(sim, () => sim.world.ramp.aircraft.some((r) => r.callsign === 'DAL2' && r.phase === 'called'));
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    removeAircraft(sim, 'DAL2');
    expect(leftovers(sim, 'DAL2')).toEqual([]);
    stepUntil(sim, () => sim.world.ramp.aircraft.some((r) => r.callsign === 'DAL1' && r.phase === 'parked'));
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a ground aircraft with a crossing asked for (13R/31L on KE, in use in the 31s) leaves nothing behind', () => {
    const sim = createSim(KJFK, { seed: 1 });
    // Eastbound on A at the A/KF junction, then right on KE to 13R/31L's hold (tower.test.ts).
    addAircraft(sim, { callsign: 'DAL4', type: 'B739', at: { kind: 'node', node: 'n13771028754', arrivedVia: 'w1356437398-n13771028753-n13771028754' } });
    say(sim, 'DAL4 taxi pad KILO via A R:KE K4 K');
    stepUntil(sim, () => sim.world.aircraft.some((a) => a.callsign === 'DAL4' && a.status === 'holding-short'));
    say(sim, 'DAL4 request-crossing');
    step(sim, 1);
    expect(sim.world.tower.requests.map((r) => r.callsign)).toEqual(['DAL4']);
    removeAircraft(sim, 'DAL4');
    expect(leftovers(sim, 'DAL4')).toEqual([]);
    step(sim, 100);
    expect(sim.world.session).toEqual({ state: 'running' });
  });

  it("an arrival waiting at a ramp entrance with no gate (a B77W at T8's S, its one B77W gate taken) leaves nothing behind", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'PRK1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g1011515879' } });
    // S's stub foot, n5763789086.
    addAircraft(sim, { callsign: 'AFR1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n5763789086', arrivedVia: null } });
    say(sim, 'AFR1 taxi ramp via S, monitor ramp');
    stepUntil(sim, () => sim.world.ramp.waiting.some((w) => w.callsign === 'AFR1'));
    removeAircraft(sim, 'AFR1');
    expect(leftovers(sim, 'AFR1')).toEqual([]);
    step(sim, 10);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });
});
