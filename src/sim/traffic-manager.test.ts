// The traffic manager (Phase 3 PLAN 3B.5; PRD §4.4, §8.5): ground stops for a destination, and new
// release times, some for aircraft already moving.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { trafficManagerFor } from '../web/game/traffic.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';
import { waitingOf } from './waiting.ts';
import { trafficManagerDecide, trapped, TRAPPED_CHANCE, type TrafficManagerOptions } from './traffic-manager.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
const MINUTE = 600;
/** A new release time every minute, and a ground stop as often, each 8–15 minutes long: the game's, only sooner. */
const OPTIONS: TrafficManagerOptions = { releaseEveryS: [60, 60], stopEveryS: [60, 60], delayS: [480, 900] };
const RELEASES: TrafficManagerOptions = { ...OPTIONS, stopEveryS: null };
const STOPS: TrafficManagerOptions = { ...OPTIONS, releaseEveryS: null };

function transmit(sim: Sim, text: string): void {
  const parsed = parseTerse(text);
  if (!parsed.ok) throw new Error(`'${text}' doesn't parse: ${parsed.error.message}`);
  applyCommand(sim, parsed.command);
}

function aircraft(sim: Sim, callsign: string) {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no ${callsign}`);
  return ac;
}

/** DAL4 for ATL at the back of 31L's line, BAW1 for LHR on A by T7: both departures, out. And an arrival. */
function scene(seed: number, options: TrafficManagerOptions | null = OPTIONS): Sim {
  const sim = createSim(KJFK, { seed, ...(options ? { trafficManager: options } : {}) });
  addAircraft(sim, { callsign: 'DAL4', type: 'A320', destination: 'ATL', at: { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } });
  addAircraft(sim, { callsign: 'BAW1', type: 'A320', destination: 'LHR', at: { kind: 'node', node: 'n45366528', arrivedVia: 'w1354939269-n45366528-n45366573' } });
  addAircraft(sim, { callsign: 'JBU9', type: 'A320', role: 'arrival', at: { kind: 'node', node: 'n9332675184', arrivedVia: 'w162541294-n2994349330-n9332675184' } });
  return sim;
}

const issued = (events: SimEvent[]) => events.filter((e) => e.type === 'ground-stop-issued' || e.type === 'release-changed');

describe('what the traffic manager issues', () => {
  it('none without the option', () => {
    const sim = scene(1, null);
    step(sim, 3 * MINUTE);
    expect(issued(drainEvents(sim))).toEqual([]);
    expect(sim.world.trafficManager).toBeNull();
  });

  it('ground stops or new release times, each only if asked for; each for a departure that is out; whole minutes, 8 to 15 on; the same for the same seed', () => {
    for (const [options, type] of [[RELEASES, 'release-changed'], [STOPS, 'ground-stop-issued']] as const) for (let seed = 1; seed <= 8; seed++) {
      const all = (s: Sim) => {
        step(s, 5 * MINUTE);
        return issued(drainEvents(s));
      };
      const got = all(scene(seed, options));
      expect(all(scene(seed, options)), `seed ${seed}`).toEqual(got);
      expect(new Set(got.map((e) => e.type)), `seed ${seed}`).toEqual(new Set([type]));
      const [e] = got;
      if (!e) throw new Error('unreachable');
      const until = e.type === 'ground-stop-issued' ? e.untilTick : e.type === 'release-changed' ? e.newReleaseTick : -1;
      expect(until % MINUTE).toBe(0);
      expect(until - e.tick).toBeGreaterThanOrEqual(8 * MINUTE);
      // Rounded up to a whole minute.
      expect(until - e.tick).toBeLessThan(16 * MINUTE);
      if (e.type === 'ground-stop-issued') {
        expect(['ATL', 'LHR']).toContain(e.destination);
        expect(e.affected).toEqual([e.destination === 'ATL' ? 'DAL4' : 'BAW1']);
      } else expect(['DAL4', 'BAW1']).toContain(e.callsign);
    }
  });

  it('the first ground stop comes sooner than the rest will, so a short session sees one: a quarter to all of the shortest wait', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const at = scene(seed, { ...STOPS, stopEveryS: [2400, 4800] }).world.trafficManager?.nextStopTick ?? -1;
      expect(at).toBeGreaterThanOrEqual(6000);
      expect(at).toBeLessThanOrEqual(24000);
    }
  });

  it('one ground stop at a time, lifted when its time is up', () => {
    const sim = scene(1);
    let stops = 0;
    let inForce: string | null = null;
    let until = -1;
    for (let t = 0; t < 60 * MINUTE; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) {
        if (e.type === 'ground-stop-issued') {
          expect(inForce).toBeNull();
          inForce = e.destination;
          until = e.untilTick;
          stops += 1;
        }
        if (e.type === 'ground-stop-lifted') {
          expect(e.destination).toBe(inForce);
          expect(sim.world.tick).toBe(until);
          inForce = null;
        }
      }
    }
    expect(stops).toBeGreaterThan(2);
    expect(sim.world.rules.groundStops).toHaveLength(stops);
  });

  it('a new release time is always later than the one it had', () => {
    const sim = scene(2);
    for (let t = 0; t < 60 * MINUTE; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'release-changed' && e.releaseTick !== null) expect(e.newReleaseTick).toBeGreaterThan(e.releaseTick);
    }
  });
});

describe('a new release time for one still on the ramp', () => {
  it("stands: ramp's draw at check-in doesn't replace it, with one or with none, nor change later draws", () => {
    for (const share of [0, 1]) {
      const checkIn = (given: boolean) => {
        const sim = createSim(KJFK, { seed: 1, releases: { share, lateS: [0, 900] } });
        addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'g744203522' } });
        if (given) aircraft(sim, 'DAL1').release = { tick: 60_000 };
        for (let t = 0; t < 6000; t++) {
          step(sim, 1);
          const e = drainEvents(sim).find((x) => x.type === 'check-in');
          if (e?.type === 'check-in') return { release: e.release, rng: sim.world.ramp.releaseRng.state };
        }
        throw new Error('no check-in');
      };
      expect(checkIn(true).release, `share ${share}`).toEqual({ tick: 60_000 });
      expect(checkIn(true).rng).toBe(checkIn(false).rng);
    }
  });
});

describe('one trapped in its line (Q: it can be hit, but much more rarely)', () => {
  it("trapped: past its line's last exit (31L's J), or tower's at the front; not one with an exit still ahead, or on no line", () => {
    const sim = scene(1);
    expect(trapped(sim, aircraft(sim, 'BAW1'))).toBe(false);
    transmit(sim, 'DAL4 taxi 31L via Z, monitor tower');
    aircraft(sim, 'DAL4').release = { tick: 200_000 };
    const track = aircraft(sim, 'DAL4').track;
    const j = track.nodeAt[track.nodes.indexOf('n4068921630')] ?? NaN;
    let seen = 0;
    for (let t = 0; t < 3000 && aircraft(sim, 'DAL4').controller === 'ground'; t++) {
      step(sim, 1);
      const ac = aircraft(sim, 'DAL4');
      if (ac.controller !== 'ground') break;
      expect(trapped(sim, ac), `s ${ac.s}`).toBe(ac.s > j);
      seen += 1;
    }
    expect(seen).toBeGreaterThan(100);
    expect(aircraft(sim, 'DAL4').controller).toBe('tower');
    expect(trapped(sim, aircraft(sim, 'DAL4'))).toBe(true);
  });

  it('is hit far less than one that can still get out of the way', () => {
    const sim = scene(1);
    transmit(sim, 'DAL4 taxi 31L via Z, monitor tower');
    aircraft(sim, 'DAL4').release = { tick: 1_000_000 };
    step(sim, 3000);
    expect(trapped(sim, aircraft(sim, 'DAL4'))).toBe(true);
    const hits = { DAL4: 0, BAW1: 0 };
    const tm = sim.world.trafficManager;
    if (!tm) throw new Error('no traffic manager');
    for (let n = 0; n < 2000; n++) {
      // Again at once, with nothing in force.
      Object.assign(tm, { nextReleaseTick: n % 2 ? sim.world.tick : null, nextStopTick: n % 2 ? null : sim.world.tick, groundStop: null });
      drainEvents(sim);
      trafficManagerDecide(sim);
      for (const e of issued(drainEvents(sim))) hits[(e.type === 'ground-stop-issued' ? e.affected[0] : e.callsign) as 'DAL4' | 'BAW1'] += 1;
    }
    expect(hits.DAL4 + hits.BAW1).toBe(2000);
    // Eligible one time in five, and then one of two.
    expect(hits.DAL4 / 2000).toBeGreaterThan(TRAPPED_CHANCE / 2 - 0.03);
    expect(hits.DAL4 / 2000).toBeLessThan(TRAPPED_CHANCE / 2 + 0.03);
  });
});

describe('what a ground stop does', () => {
  const tmOf = (sim: Sim) => {
    const tm = sim.world.trafficManager;
    if (!tm) throw new Error('no traffic manager');
    return tm;
  };
  /** A sim whose traffic manager issues nothing by itself; `stop` puts a ground stop in force. */
  function quiet(): Sim {
    const sim = createSim(KJFK, { seed: 1, trafficManager: OPTIONS });
    Object.assign(tmOf(sim), { nextReleaseTick: null, nextStopTick: null });
    return sim;
  }
  const stop = (sim: Sim, destination: string, ticks: number) => {
    tmOf(sim).groundStop = { destination, fromTick: sim.world.tick, untilTick: sim.world.tick + ticks };
  };
  /** An A320 for ATL at the back of 31L's line, cleared to it and handed to tower. */
  function inLine(sim: Sim): void {
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', destination: 'ATL', at: { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } });
    transmit(sim, 'DAL4 taxi 31L via Z, monitor tower');
  }
  const run = (sim: Sim, ticks: number): SimEvent[] => {
    step(sim, ticks);
    return drainEvents(sim);
  };

  it("acceptance: at busy on KJFK, one it's issued for reaches the front and isn't launched; once it lifts, it is", () => {
    const options = trafficManagerFor('busy', true);
    if (!options) throw new Error('none at busy');
    const sim = createSim(KJFK, { seed: 1, trafficManager: options });
    tmOf(sim).nextReleaseTick = null;
    // In line, still short of J, when the first stop comes.
    step(sim, (tmOf(sim).nextStopTick ?? NaN) - 300);
    inLine(sim);
    const issuedStop = run(sim, 301).find((e) => e.type === 'ground-stop-issued');
    if (issuedStop?.type !== 'ground-stop-issued') throw new Error('no ground stop');
    expect(issuedStop).toMatchObject({ destination: 'ATL', affected: ['DAL4'] });
    const held = run(sim, issuedStop.untilTick - 1 - sim.world.tick);
    expect(held.map((e) => e.type)).toContain('tower-accepted');
    expect(held.map((e) => e.type)).not.toContain('lining-up');
    expect(sim.world.tower.departures).toMatchObject([{ callsign: 'DAL4', hold: { kind: 'ground-stop', destination: 'ATL' } }]);
    const after = run(sim, 2000);
    expect(after.map((e) => e.type)).toEqual(expect.arrayContaining(['ground-stop-lifted', 'lining-up', 'took-off']));
  });

  it('one tower is already lining up goes; one bound elsewhere is untouched', () => {
    const sim = quiet();
    inLine(sim);
    for (let t = 0; t < 4000 && aircraft(sim, 'DAL4').status !== 'lining-up'; t++) step(sim, 1);
    stop(sim, 'ATL', 9000);
    expect(run(sim, 2000).map((e) => e.type)).toContain('took-off');
    const other = quiet();
    inLine(other);
    stop(other, 'LHR', 9000);
    expect(run(other, 4000).map((e) => e.type)).toContain('took-off');
  });

  it("a release window that closes under it isn't a miss; when it lifts, that one gets a new time", () => {
    const sim = quiet();
    inLine(sim);
    // Its window is open now, and closes at tick 2000, under the stop.
    aircraft(sim, 'DAL4').release = { tick: -1000 };
    stop(sim, 'ATL', 6000);
    run(sim, 5999);
    expect(sim.world.rules.missedReleases).toEqual([]);
    expect(aircraft(sim, 'DAL4').release).toEqual({ tick: -1000 });
    const lifted = run(sim, 1);
    expect(lifted.filter((e) => e.type === 'release-changed')).toMatchObject([{ callsign: 'DAL4', releaseTick: -1000, newReleaseTick: 12000 }]);
    run(sim, 3000);
    expect(sim.world.rules.missedReleases).toEqual([]);
    expect(aircraft(sim, 'DAL4').release).toEqual({ tick: 12000 });
  });

  it('ramp keeps one bound there at its gate, and lets it push once it lifts; another pushes meanwhile', () => {
    const sim = quiet();
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', destination: 'ATL', at: { kind: 'gate', gate: 'g744203522' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', destination: 'LHR', at: { kind: 'gate', gate: 'g744203549' } });
    for (const r of sim.world.ramp.aircraft) r.readyTick = 100;
    stop(sim, 'ATL', 3000);
    const pushed = (events: SimEvent[]) => events.filter((e) => e.type === 'pushback').map((e) => e.callsign);
    expect(pushed(run(sim, 2999))).toEqual(['DAL2']);
    expect(waitingOf(sim, 'DAL1')).toEqual({ kind: 'ground-stop', destination: 'ATL', sinceTick: 100 });
    // It isn't metering's: that's for a backup.
    expect(sim.world.rules.gateHolds).toEqual([]);
    expect(pushed(run(sim, 3000))).toEqual(['DAL1']);
  });
});
