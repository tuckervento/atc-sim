// See-and-avoid (traffic.ts) where the airport graph understates nearness: two nodes close in
// the plane with no edge between them. The seed-6 head-on (investigations/seed6-head-on.md):
// KJFK's T7 has two ramp edges named W, rhW and rhW2, 2.4 m apart, each 11 m from the same fork
// on W. A departure idle at one is on no edge of an arrival's track to the other, nor on any edge
// at a node of it, so neither the in-line nor the occupied-node rule saw it.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, footprintsOverlap, getGridlocks, getSession, removeAircraft, step, type AircraftTypeCode, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

/**
 * KJFK with T7's twin W ramp edges as seed 6 found them: rhW2's node 2.4 m from rhW, its own stub
 * off W's fork and its lane, joined to rhW by nothing. 1.13c merged the twins in the data (Q);
 * the footprint rule's regression tests keep the real geometry that broke the graph-only rules.
 */
const KJFK_TWINS = indexAirport(
  loadAirport(kjfkBase, {
    ...kjfkOverrides,
    nodes: { ...kjfkOverrides.nodes, remove: kjfkOverrides.nodes.remove.filter((n) => n !== 'n9328526607') },
    edges: {
      ...kjfkOverrides.edges,
      patch: [...kjfkOverrides.edges.patch, { id: 'w1011116770-n9328549521-n9328526607', name: 'W' }],
      add: kjfkOverrides.edges.add.filter((e) => e.id !== 'x13c-W2-lane'),
      remove: kjfkOverrides.edges.remove.filter((id) => !['w1011116770-n9328549521-n9328526607', 'w1011116770-n9328526607-n9328549519'].includes(id)),
    },
    rampHandoffs: { ...kjfkOverrides.rampHandoffs, add: [...kjfkOverrides.rampHandoffs.add, { id: 'rhW2', name: 'W', node: 'n9328526607', use: 'both', terminals: ['T7'] }] },
  }),
);

/** T7's twin W ramp edges (KJFK_TWINS), the fork on W they share, and the W edge before the fork. */
const RH_W = 'n9328534916';
const RH_W2 = 'n9328526607';
const RH_W2_LANE = 'w1011116770-n9328526607-n9328549519';
const W_BEFORE_FORK = 'w1256904562-n2994352435-n2994352438';

function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

function aircraft(sim: Sim, callsign: string) {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no ${callsign}`);
  return ac;
}

/** Steps `ticks`, failing at the first tick two footprints overlap. */
function stepClear(sim: Sim, ticks: number, pairs: [string, string][]): void {
  for (let t = 0; t < ticks; t++) {
    step(sim, 1);
    for (const [a, b] of pairs) {
      if (footprintsOverlap(sim, a, b)) throw new Error(`tick ${sim.world.tick}: ${a} and ${b} overlap`);
    }
  }
}

describe('see-and-avoid at nodes close in the plane but not joined in the graph', () => {
  it('KJFK T7 twin W ramp edges (seed-6 head-on): an arrival taxiing in to rhW stops short of a departure idle at rhW2, 2.4 m away', () => {
    const sim = createSim(KJFK_TWINS, { seed: 1 });
    // The departure, checked in and left idle: ground's, nose on rhW2, its body back along the lane.
    addAircraft(sim, { callsign: 'DEP1', type: 'B738', terminal: 'T7', at: { kind: 'node', node: RH_W2, arrivedVia: RH_W2_LANE } });
    // The arrival on W, past 31R, heading for the fork.
    addAircraft(sim, { callsign: 'ARR1', type: 'A333', role: 'arrival', terminal: 'T7', at: { kind: 'edge', edge: W_BEFORE_FORK, from: 'n2994352438', distanceM: 80 } });
    transmit(sim, 'ARR1 taxi ramp T7 via W');
    const arr = aircraft(sim, 'ARR1');
    // The geometry under test: the route ends at rhW, not at the departure's own node.
    expect(arr.track.nodes.at(-1)).toBe(RH_W);

    // 90 s: well past the time to reach rhW (about 130 m at up to 20 kt).
    stepClear(sim, 900, [['ARR1', 'DEP1']]);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(arr.v).toBe(0);
    expect(arr.blockedBy).toBe('DEP1');
    expect(arr.s).toBeLessThan(arr.track.lengthM);
  });

  // A body the graph does find, but only far along the track: past a sharp bend. KJFK's NA stub
  // leaves A northbound and doubles back south-east to T1's ramp edge rhNA. An aircraft standing
  // on it has its wing and tailplane over A, beside the approach, though along the track it's
  // past the bend. The in-line rule's stop, SPACING_M short of its tail along the track, is
  // already inside its footprint. (Found by the app-traffic sweep, seed 8, after the first fix.)
  it('KJFK T1 rhNA: an aircraft taxiing up A to NA stops short of one standing on the NA stub, whose wing is over A before the bend', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DLH1', type: 'A333', role: 'arrival', terminal: 'T1', at: { kind: 'node', node: 'n1743728095', arrivedVia: 'w403398896-n4057452593-n1743728095' } });
    addAircraft(sim, { callsign: 'LOT1', type: 'B789', role: 'arrival', terminal: 'T1', at: { kind: 'edge', edge: 'w1356437398-n2994352436-n1743722028', from: 'n1743722028', distanceM: 70 } });
    transmit(sim, 'LOT1 taxi ramp T1 via A NA');
    const lot = aircraft(sim, 'LOT1');
    expect(lot.track.nodes.at(-1)).toBe('n1743728095');

    stepClear(sim, 900, [['LOT1', 'DLH1']]);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(lot.v).toBe(0);
    expect(lot.blockedBy).toBe('DLH1');
  });

  // The ramp's departure from T7 gate 10 taxis out along the rhW2 lane (53 m) and checks in at
  // rhW2; ground's arrival comes down W to rhW. Head-on, 162° apart, and neither ever on an edge
  // of the other's track. Before the footprint rule, every one of these timings collided.
  for (const leadTicks of [0, 60, 120]) {
    it(`KJFK T7 twin W ramp edges, both moving head-on (the arrival starts ${leadTicks / 10} s before the departure taxis out): whoever gets there first stops at its end, the other stops short, blocked by it; they never overlap`, () => {
      const sim = createSim(KJFK_TWINS, { seed: 1 });
      addAircraft(sim, { callsign: 'DEP2', type: 'B738', at: { kind: 'gate', gate: 'g1011116768' } });
      const record = () => sim.world.ramp.aircraft.find((r) => r.callsign === 'DEP2');
      for (let t = 0; record()?.phase !== 'pushed'; t++) {
        if (t > 20_000) throw new Error('DEP2 never finished its pushback');
        step(sim, 1);
      }
      const pushed = record();
      if (!pushed) throw new Error('no DEP2 record');
      // It taxis out PUSH_SETTLE_S (30 s) after the push ends.
      step(sim, pushed.since + 300 - leadTicks - sim.world.tick);
      addAircraft(sim, { callsign: 'ARR2', type: 'A333', role: 'arrival', terminal: 'T7', at: { kind: 'edge', edge: W_BEFORE_FORK, from: 'n2994352438', distanceM: 80 } });
      transmit(sim, 'ARR2 taxi ramp T7 via W');
      const [dep, arr] = [aircraft(sim, 'DEP2'), aircraft(sim, 'ARR2')];
      expect(arr.track.nodes.at(-1)).toBe(RH_W);

      stepClear(sim, 1200, [['ARR2', 'DEP2']]);
      expect(getSession(sim)).toEqual({ state: 'running' });
      expect(sim.world.rules.gridlocks).toEqual([]);
      expect([dep.v, arr.v]).toEqual([0, 0]);
      // One is at its end (the ramp edge it was going to); the other short of its own, blocked by it.
      const short = [dep, arr].filter((ac) => ac.s < ac.track.lengthM);
      expect(short).toHaveLength(1);
      const [waiting] = short;
      expect(waiting?.blockedBy).toBe(waiting === dep ? 'ARR2' : 'DEP2');
    });
  }
});

describe('a junction box kept clear (1.14, C3 seed 2 at J/Z)', () => {
  // ASA7108 stopped on J 18.4 m short of J/Z behind traffic on Z; that traffic moves up the line
  // as UAE8244, a B77W, comes down Z. ASA7108, still waiting, gave way to UAE8244, whose wing
  // couldn't pass ASA7108's nose: it stopped 16 m short, its wings over J/Z, and each waited for
  // the other until the gridlock rule ended the session.
  it('the one already at the junction goes, and the mover stops clear of the junction: both get through', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'EIN4349', type: 'A320', at: { kind: 'edge', edge: 'w5938318-n4068921630-n8025529445', from: 'n4068921630', distanceM: 40 } });
    addAircraft(sim, { callsign: 'ASA7108', type: 'B738', at: { kind: 'edge', edge: 'w5786911-n5324450221-n4068921630', from: 'n5324450221', distanceM: 99.5 - 18.4 } });
    addAircraft(sim, { callsign: 'UAE8244', type: 'B77W', at: { kind: 'edge', edge: 'w162541291-n4068921630-n10709945044', from: 'n10709945044', distanceM: 150 } });
    transmit(sim, 'EIN4349 taxi 31L via Z');
    transmit(sim, 'ASA7108 taxi 31L via J R:Z');
    transmit(sim, 'UAE8244 taxi 31L via Z');
    const past = (callsign: string) => {
      const ac = aircraft(sim, callsign);
      const j = ac.track.nodes.indexOf('n4068921630');
      return j >= 0 && ac.s > (ac.track.nodeAt[j] ?? Infinity);
    };
    for (let t = 0; t < 3 * 60 * 10 && !(past('ASA7108') && past('UAE8244')); t++) step(sim, 1);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect([past('ASA7108'), past('UAE8244')]).toEqual([true, true]);
  });
});

describe('a waiter beside a narrow wedge waits clear of the ways on through the junction (3A.20, Q 2026-12-12; C3 seed 1 at B/Q)', () => {
  // South of B/Q, B curves back toward Q (they meet again at MB), so the two run 5-34 m apart.
  // VIR9880 (A333), coming north-west up Q to turn onto B, stops for ITY5985 (A333) as it goes
  // south through B/Q. By the junction rules alone that was 57 m short, its wing over B's lane just
  // ahead of ITY, which, held by traffic ahead, then couldn't pass: a gridlock, never touching.
  // From 1.14 to 2026-11-21 the sim pulled such a stop back out of the other's path; Q dropped that,
  // since it needs the other's route ahead, which a pilot can't know (investigations/
  // 1.14-rules-and-load.md, rule 6), and this test pinned the gridlock as the player's. Since 3A.20 a
  // yielder waits clear of every way the mover could go on through the junction, followed until its
  // body is out of the junction's reach: B south of B/Q is one, so VIR waits about 83 m short, from
  // the taxiways alone (Q, 2026-12-12: accepted).
  it('the waiter stops back out of the wedge, and both get through without touching', () => {
    const sim = createSim(KJFK, { seed: 1 });
    // Traffic ahead of ITY on B, until VIR has stopped.
    addAircraft(sim, { callsign: 'BLK1', type: 'A320', at: { kind: 'edge', edge: 'w5786355-n45349123-n45345623', from: 'n45345623', distanceM: 141 } });
    // ITY at B/N off N, for B south (N L:B ...); VIR at A/MB/Q off MB, for B south (MB L:Q L:B ...).
    addAircraft(sim, { callsign: 'ITY5985', type: 'A333', at: { kind: 'node', node: 'n45350009', arrivedVia: 'w162499979-n45350009-n2994352436' } });
    addAircraft(sim, { callsign: 'VIR9880', type: 'A333', at: { kind: 'node', node: 'n1743999301', arrivedVia: 'w1356437397-n4057465074-n1743999301' } });
    transmit(sim, 'ITY5985 taxi 31L via L:B R:J R:Z');
    const pairs: [string, string][] = [['ITY5985', 'VIR9880'], ['ITY5985', 'BLK1']];
    stepClear(sim, 100, pairs);
    transmit(sim, 'VIR9880 taxi ramp T4 via L:Q L:B L:G L:A R:A10');
    for (let t = 0; t < 120 * 10 && !(aircraft(sim, 'VIR9880').v === 0 && aircraft(sim, 'VIR9880').blockedBy !== null); t++) stepClear(sim, 1, pairs);
    const vir = aircraft(sim, 'VIR9880');
    expect(vir.blockedBy).toBe('ITY5985');
    const BQ = 'n45345623';
    const atBQ = (ac: ReturnType<typeof aircraft>) => {
      const at = ac.track.nodeAt[ac.track.nodes.indexOf(BQ)];
      if (at === undefined) throw new Error(`${ac.callsign} doesn't go through B/Q`);
      return at;
    };
    // Out of the wedge: farther back than the junction rules alone put it (57 m).
    expect(atBQ(vir) - vir.s).toBeGreaterThan(80);
    removeAircraft(sim, 'BLK1');
    stepClear(sim, 4 * 60 * 10, [['ITY5985', 'VIR9880']]);
    expect(getGridlocks(sim)).toEqual([]);
    expect(getSession(sim)).toEqual({ state: 'running' });
    for (const ac of [aircraft(sim, 'ITY5985'), vir]) expect(ac.s, ac.callsign).toBeGreaterThan(atBQ(ac));
  });
});

describe('a taxiing aircraft gives way to one pushing back across its way (F2; 0.75 seed 5 at A1)', () => {
  // ANA5193 (B77W) pushes from T7's g1011144698 back along the lane beside A1, and in its last
  // stretch its body comes out over taxiway A. JBU3243 (A321), at 10.25 m/s along A, planned against
  // where the B77W was, since bodies ahead never move back, except a pushback; the push leg itself
  // looks out for nothing (ramp.ts). They met just past A/A1. A pilot sees an aircraft being pushed
  // (beacon, tug, moving back) and holds off until it's done (Q's test, 2026-11-21).
  it('the taxiing one stops short of what the push has still to sweep, then goes on once it has: no contact', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'ANA5193', type: 'B77W', at: { kind: 'gate', gate: 'g1011144698' } });
    let pushedAt = -1;
    for (let t = 0; t < 3000 && pushedAt < 0; t++) {
      stepClear(sim, 1, []);
      if (sim.world.ramp.aircraft.some((r) => r.callsign === 'ANA5193' && r.phase === 'pushback')) pushedAt = sim.world.tick;
    }
    expect(pushedAt).toBeGreaterThan(0);
    // 27 s into the push, JBU3243 at U south of A, already at its taxi speed, cleared along A past
    // A1 (the soak's timing: with no give-way it reaches ANA5193's swept tail 49 s later).
    stepClear(sim, 270, []);
    addAircraft(sim, { callsign: 'JBU3243', type: 'A321', at: { kind: 'node', node: 'n45294131', arrivedVia: 'w5784731-n45294530-n45294131' }, speedMps: 10.25 });
    transmit(sim, 'JBU3243 taxi ramp T5 via U A F');
    const pair: [string, string][] = [['ANA5193', 'JBU3243']];
    let gaveWay = false;
    const past = () => {
      const jbu = aircraft(sim, 'JBU3243');
      const j = jbu.track.nodes.indexOf('n1744034744'); // A/VV, past A/A1
      return j >= 0 && jbu.s > (jbu.track.nodeAt[j] ?? Infinity);
    };
    for (let t = 0; t < 5 * 60 * 10 && !past(); t++) {
      stepClear(sim, 1, pair);
      const jbu = aircraft(sim, 'JBU3243');
      if (jbu.v === 0 && jbu.blockedBy === 'ANA5193') gaveWay = true;
    }
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(gaveWay).toBe(true);
    expect(past()).toBe(true);
  });
});

describe('a taxiing aircraft gives way to one turning in to its gate (load 1 seed 5 at T8 32F; investigations/load1-seed5-gate-turn-collision.md)', () => {
  // QTR3890 (B77W) taxied in through S to g1011515879, whose lead-in runs south beside A, then curls
  // left about 160 degrees: on the curl its tail swings out west over A. QTR968 (A359), northbound on
  // A at 10.3 m/s, planned against where the B77W was, and saw its tail coming 2.8 s before they
  // met. A pilot sees an aircraft turning in, and holds off what it's about to sweep.
  /**
   * A B77W in through S to g1011515879 (the only gate it can take), and, `delay` ticks after ramp
   * takes it, an A359 northbound on A, `distanceM` up its stretch beside the gate, at `speedMps`,
   * cleared on past. Fails at any contact. Gives whether the A359 gave way, and how it came out.
   */
  function passing(delay: number, distanceM: number, speedMps: number): { gaveWay: boolean; past: boolean; phase: string | undefined; gridlocks: number; s: number } {
    const sim = createSim(KJFK, { seed: 1 });
    // Short of entrance S, on SA.
    addAircraft(sim, { callsign: 'QTR3890', type: 'B77W', airline: 'QTR', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n9332675184', arrivedVia: 'w162541294-n2994349330-n9332675184' } });
    transmit(sim, 'QTR3890 taxi ramp T8 via SA S, contact ramp');
    const r = () => sim.world.ramp.aircraft.find((x) => x.callsign === 'QTR3890');
    for (let t = 0; t < 600 && r()?.phase !== 'taxi-in'; t++) stepClear(sim, 1, []);
    expect(r()).toMatchObject({ phase: 'taxi-in', gate: 'g1011515879' });
    stepClear(sim, delay, []);
    addAircraft(sim, { callsign: 'QTR968', type: 'A359', airline: 'QTR', role: 'arrival', terminal: 'T8', at: { kind: 'edge', edge: 'w5847003-n45366528-n4057425340', from: 'n45366528', distanceM }, speedMps });
    transmit(sim, 'QTR968 taxi ramp T8 via A R:TA');
    const past = () => {
      const qtr = aircraft(sim, 'QTR968');
      const j = qtr.track.nodes.indexOf('n2994349330'); // A/SA, past the gate
      return j >= 0 && qtr.s - qtr.lengthM > (qtr.track.nodeAt[j] ?? Infinity);
    };
    let gaveWay = false;
    for (let t = 0; t < 5 * 60 * 10 && !(past() && r()?.phase === 'parked'); t++) {
      stepClear(sim, 1, [['QTR3890', 'QTR968']]);
      if (aircraft(sim, 'QTR968').blockedBy === 'QTR3890') gaveWay = true;
    }
    expect(getSession(sim)).toEqual({ state: 'running' });
    return { gaveWay, past: past(), phase: r()?.phase, gridlocks: sim.world.rules.gridlocks.length, s: aircraft(sim, 'QTR968').s };
  }

  it('the taxiing one holds off the ground the turn still has to sweep: no contact, and both go on', () => {
    // Seed 5's timing: 32.5 s after ramp took it, QTR968 was 90 m up this stretch of A.
    expect(passing(325, 90, 10.3)).toMatchObject({ gaveWay: true, past: true, phase: 'parked', gridlocks: 0 });
  });

  it('whenever it comes by: neither contact nor a standoff, where it stops inside the turn and ramp waits for it (hard mode, 0.75 seed 10, CPA365 and CPA6859)', () => {
    const bad: string[] = [];
    for (let delay = 0; delay <= 450; delay += 25) {
      let got: string;
      try {
        const { past, phase } = passing(delay, 20, 9.5);
        got = past && phase === 'parked' ? 'ok' : `standoff: ${past ? 'past' : 'stopped'}, ${phase}`;
      } catch (e) {
        got = e instanceof Error ? (e.message.split('\n')[0] ?? '') : String(e);
      }
      if (got !== 'ok') bad.push(`${delay / 10} s: ${got}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
});

describe('an arrival cleared to an entrance a push sweeps (F2; 0.75 seed 2 at S/SA, 0.5 seed 8 at A10)', () => {
  // A ground arrival, cleared to a ramp entrance with "contact ramp", came up while a departure
  // was pushing across where it would stop. Before it gave way to the push (above): at S/SA,
  // either they met, or the arrival stopped in the push's way and neither could move (the push
  // waited for it, ramp couldn't take it in past the push); at A10 they met.
  function pushThenArrival(pusher: { callsign: string; type: AircraftTypeCode; gate: string }, arrival: { callsign: string; type: AircraftTypeCode; node: string; arrivedVia: string; clearance: string }, delayS: number): void {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: pusher.callsign, type: pusher.type, at: { kind: 'gate', gate: pusher.gate } });
    for (let t = 0; t < 3000 && !sim.world.ramp.aircraft.some((r) => r.callsign === pusher.callsign && r.phase === 'pushback'); t++) stepClear(sim, 1, []);
    stepClear(sim, delayS * 10, []);
    addAircraft(sim, { callsign: arrival.callsign, type: arrival.type, at: { kind: 'node', node: arrival.node, arrivedVia: arrival.arrivedVia }, speedMps: 10 });
    transmit(sim, `${arrival.callsign} ${arrival.clearance}`);
    const pair: [string, string][] = [[pusher.callsign, arrival.callsign]];
    let [checkedIn, atGate] = [false, false];
    for (let t = 0; t < 20 * 60 * 10 && !(checkedIn && atGate); t++) {
      stepClear(sim, 1, pair);
      for (const e of drainEvents(sim)) {
        if (e.type === 'check-in' && e.callsign === pusher.callsign) checkedIn = true;
        if (e.type === 'arrived-at-gate' && e.callsign === arrival.callsign) atGate = true;
      }
    }
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect({ checkedIn, atGate }).toEqual({ checkedIn: true, atGate: true });
  }
  // FIN4186 pushes from T8's g1011515879 (its plan swings into g1011515875, out by T), through S/SA.
  const fin = { callsign: 'FIN4186', type: 'A359' as const, gate: 'g1011515879' };
  // IBE4347 at B/S, along B, cleared down S to T8's entrance S (S/SA).
  const ibe = { callsign: 'IBE4347', type: 'A321' as const, node: 'n45365547', arrivedVia: 'w162535324-n45366012-n45365547', clearance: 'taxi ramp T8 via S, contact ramp' };
  it('S/SA, the arrival 60 s into the push (was: each waiting for the other): both finish', () => pushThenArrival(fin, ibe, 60), 60_000);
  it('S/SA, the arrival 70 s into the push (was: a collision): both finish', () => pushThenArrival(fin, ibe, 70), 60_000);
  it('A10, the arrival as the push starts (was: a collision): both finish', () =>
    pushThenArrival(
      { callsign: 'UAE6605', type: 'B77W', gate: 'g744203532' },
      { callsign: 'SIA7578', type: 'A359', node: 'n1743805030', arrivedVia: 'w1356437398-n1743805030-n4058789627', clearance: 'taxi ramp T4 via A R:A10, contact ramp' },
      0,
    ), 60_000);
});
