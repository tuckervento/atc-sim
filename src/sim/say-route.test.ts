// Saying a drawn route (3A.1): the command for a drawn path must resolve, through the sim's own
// resolver, to exactly the drawn edges.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { departsFrom, edgesAt, indexAirport, otherEnd, withConfiguration, type AirportIndex } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { resolveRoute, type RouteStart } from './route.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, step } from './sim.ts';
import { toTerse } from '../voice/answer.ts';
import type { Taxi, Transmission } from './commands.ts';
import { sayRoute, type DrawnPath, type SaidRoute } from './say-route.ts';
import { parseTerse } from './terse.ts';
import { configuredExits } from './test/flows.ts';
import { findRoute, type RouteGoal } from './test/routes.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
/** The 4s, so the bot's paths also go to 4L's lines (runway-configs 3.1). */
const KJFK_4S = indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s'));

/** Mulberry32: the tests' seeded randomness. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Every goal a drawn route can end at: each departure line's runway, of the ends the configuration
 * departs from (elsewhere a line's front is a hold short, runway-configs 3.1), each arrival
 * entrance, each holding area.
 */
function goals(index: AirportIndex): RouteGoal[] {
  const a = index.airport;
  return [
    ...a.departureLines.filter((l) => departsFrom(a, l.runwayEnd)).map((l): RouteGoal => ({ kind: 'runway', end: l.runwayEnd })),
    ...a.rampHandoffs.filter((h) => h.use !== 'departures').flatMap((h) => (h.terminals ?? []).slice(0, 1).map((t): RouteGoal => ({ kind: 'ramp', terminal: t, handoff: h.id }))),
    ...a.holdingAreas.map((h): RouteGoal => ({ kind: 'holding', area: h.id })),
  ];
}

/** Departures at each entrance off each ramp lane, arrivals off each configured exit, and 30 seeded mid-taxiway starts. */
function starts(index: AirportIndex): { label: string; start: RouteStart }[] {
  const out: { label: string; start: RouteStart }[] = [];
  for (const h of index.airport.rampHandoffs.filter((h) => h.use !== 'arrivals')) {
    for (const lane of edgesAt(index, h.node).filter((e) => e.kind === 'rampLane')) {
      out.push({ label: `departure ${h.name} (${lane.id})`, start: { node: h.node, arrivedVia: lane.id, terminal: h.terminals?.[0] ?? null } });
    }
  }
  for (const exit of configuredExits(index)) {
    const edge = index.edges.get(exit.edge);
    // Off the runway: at the exit edge's far end, having come along it.
    if (edge) out.push({ label: `arrival ${exit.id}`, start: { node: otherEnd(edge, exit.node), arrivedVia: exit.edge, terminal: null } });
  }
  const taxiways = [...index.edges.values()].filter((e) => e.kind === 'taxiway' && e.name !== undefined && e.closed === undefined);
  const random = rng(31);
  for (let i = 0; i < 30; i++) {
    const edge = taxiways[Math.floor(random() * taxiways.length)];
    if (edge) out.push({ label: `mid-taxiway ${edge.name} (${edge.id})`, start: { node: edge.to, arrivedVia: edge.id, terminal: null } });
  }
  return out;
}

function exactly(drawn: DrawnPath, edges: readonly string[]): boolean {
  return edges.length === drawn.edges.length && edges.every((e, i) => e === drawn.edges[i]);
}

interface BotCase {
  label: string;
  start: RouteStart;
  drawn: DrawnPath;
  said: SaidRoute;
}

const cached = new Map<AirportIndex, BotCase[]>();

/** Every path the bot finds from `starts()` to `goals()` at `index` (the 31s unless given), and what sayRoute says for it. Computed once. */
function botCases(index: AirportIndex = KJFK): BotCase[] {
  const known = cached.get(index);
  if (known) return known;
  const cases: BotCase[] = [];
  for (const { label, start } of starts(index)) {
    for (const goal of goals(index)) {
      const begin = { ...start, terminal: goal.kind === 'ramp' ? goal.terminal : start.terminal };
      const found = findRoute(index, begin, goal, null);
      if (!found) continue;
      const drawn: DrawnPath = { nodes: found.path.nodes, edges: found.path.edges };
      cases.push({ label: `${label} → ${JSON.stringify(goal)} (bot: ${found.via})`, start: begin, drawn, said: sayRoute(index, begin, drawn) });
    }
  }
  cached.set(index, cases);
  return cases;
}

const viaOf = (taxi: Taxi) => taxi.via.map((v) => `${v.turn === null ? '' : v.turn === 'left' ? 'L:' : 'R:'}${v.taxiway}`).join(' ');

describe('sayRoute at KJFK', () => {
  it.each([['31s', KJFK], ['4s', KJFK_4S]] as const)('says every path the bot finds, and the clearance resolves to exactly the drawn edges (%s)', (_, index) => {
    const failures: string[] = [];
    const cases = botCases(index);
    for (const { label, start, drawn, said } of cases) {
      if (!said.ok) {
        failures.push(`${label}: ${said.reason} at ${said.at}`);
        continue;
      }
      const again = resolveRoute(index, said.taxi, start);
      if (again.type !== 'path' || !exactly(drawn, again.edges)) failures.push(`${label}: said ${viaOf(said.taxi)}, resolves elsewhere`);
    }
    console.info(`sayRoute on ${cases.length} bot paths; ${failures.length} failures${failures.length > 0 ? `:\n${failures.slice(0, 30).join('\n')}` : ''}`);
    expect(cases.length).toBeGreaterThan(500);
    expect(failures).toEqual([]);
    // The first test to call botCases() pays for its ~1,400 route searches.
  }, 60_000);

  it('says a turn only where it is needed: without any one of them, the clearance resolves elsewhere or is ambiguous', () => {
    const failures: string[] = [];
    let turns = 0;
    for (const { label, start, drawn, said } of botCases()) {
      if (!said.ok) continue;
      said.taxi.via.forEach((item, i) => {
        if (item.turn === null) return;
        turns++;
        const without: Taxi = { ...said.taxi, via: said.taxi.via.map((v, j) => (j === i ? { ...v, turn: null } : v)) };
        const result = resolveRoute(KJFK, without, start);
        if (result.type === 'path' && exactly(drawn, result.edges)) failures.push(`${label}: said ${viaOf(said.taxi)}; ${item.taxiway}'s turn isn't needed`);
      });
    }
    console.info(`sayRoute: ${turns} turns said on bot paths`);
    expect(turns).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });

  it('round-trips through the console: parseTerse(toTerse(it)) is the same transmission', () => {
    const failures: string[] = [];
    for (const { label, said } of botCases()) {
      if (!said.ok) continue;
      const tx: Transmission = { type: 'transmission', callsign: 'TST1', instructions: said.instructions };
      const text = toTerse(tx);
      const back = parseTerse(text);
      if (!back.ok) failures.push(`${label}: "${text}" doesn't parse: ${back.error.message}`);
      else if (JSON.stringify(back.command) !== JSON.stringify(tx)) failures.push(`${label}: "${text}" parses to ${JSON.stringify(back.command)}`);
    }
    expect(failures).toEqual([]);
  });

  it("can't say a path that passes a junction with the next taxiway and takes it later: the aircraft turns at the first (on B, onto WW)", () => {
    // From a seeded random walk: on B, the drawn path goes on along B and reaches WW through an
    // unnamed connector, but "B WW" turns onto WW where the aircraft is.
    const start: RouteStart = { node: 'n9328929528', arrivedVia: 'w5786355-n45299585-n9328929528', terminal: 'T1' };
    const nodes = ['n9328929528', 'n9328912810', 'n9328929520', 'n9328929527', 'n13771028762'];
    const edges = ['w5786355-n9328929528-n9328912810', 'w1011156077-n9328912810-n9328929520', 'w1011156077-n9328929520-n9328929527', 'w1011156078-n9328929527-n13771028762'];
    expect(edges.map((e) => KJFK.edges.get(e)?.name ?? '·')).toEqual(['B', '·', '·', 'WW']);
    const handoff = KJFK.airport.rampHandoffs.find((h) => h.name === 'MA');
    if (!handoff) throw new Error('no entrance MA');
    const rest = findRoute(KJFK, { node: 'n13771028762', arrivedVia: edges.at(-1) ?? null, terminal: 'T1' }, { kind: 'ramp', terminal: 'T1', handoff: handoff.id }, null);
    if (!rest) throw new Error('no route on from WW to MA');
    const result = sayRoute(KJFK, start, { nodes: [...nodes, ...rest.path.nodes.slice(1)], edges: [...edges, ...rest.path.edges] });
    expect(result).toMatchObject({ ok: false, at: 0 });
    expect(result.ok ? '' : result.reason).toContain('first junction');
  });

  it.each([['31s', KJFK], ['4s', KJFK_4S]] as const)('on 500 seeded random paths (a random walk, then the bot to a random goal): anything it says resolves to exactly the drawn edges (%s)', (_, index) => {
    const random = rng(7);
    const pick = <T>(xs: readonly T[]): T | undefined => xs[Math.floor(random() * xs.length)];
    const taxiways = [...index.edges.values()].filter((e) => e.kind === 'taxiway' && e.name !== undefined && e.closed === undefined);
    const all = goals(index);
    const failures: string[] = [];
    let [walked, said] = [0, 0];
    while (walked < 500) {
      const first = pick(taxiways);
      if (!first) throw new Error('no taxiways');
      const start: RouteStart = { node: first.to, arrivedVia: first.id, terminal: null };
      const nodes = [start.node];
      const edges: string[] = [];
      for (let steps = Math.floor(random() * 8); steps > 0; steps--) {
        const at = nodes.at(-1) ?? '';
        const came = edges.at(-1) ?? start.arrivedVia;
        const next = pick(edgesAt(index, at).filter((e) => e.kind === 'taxiway' && e.closed === undefined && e.id !== came && !edges.includes(e.id)));
        if (!next) break;
        edges.push(next.id);
        nodes.push(otherEnd(next, at));
      }
      const goal = pick(all);
      if (!goal) throw new Error('no goals');
      const terminal = goal.kind === 'ramp' ? goal.terminal : null;
      const from: RouteStart = { node: nodes.at(-1) ?? start.node, arrivedVia: edges.at(-1) ?? start.arrivedVia, terminal };
      const rest = findRoute(index, from, goal, null);
      if (!rest || rest.path.edges.some((e) => edges.includes(e))) continue;
      walked++;
      const drawn: DrawnPath = { nodes: [...nodes, ...rest.path.nodes.slice(1)], edges: [...edges, ...rest.path.edges] };
      const result = sayRoute(index, { ...start, terminal }, drawn);
      const label = `from ${first.id}, ${drawn.edges.map((e) => index.edges.get(e)?.name ?? '·').join(' ')}`;
      if (!result.ok) {
        if (result.at < 0 || result.at >= drawn.nodes.length) failures.push(`${label}: at ${result.at} is off the path`);
        continue;
      }
      said++;
      const again = resolveRoute(index, result.taxi, { ...start, terminal });
      if (again.type !== 'path' || !exactly(drawn, again.edges)) failures.push(`${label}: said, but resolves elsewhere`);
    }
    console.info(`sayRoute on ${walked} random paths: said ${said}`);
    expect(said).toBeGreaterThan(0);
    expect(failures).toEqual([]);
    // About 2 s alone, past 5 s with the whole suite running in parallel.
  }, 60_000);
});

const TEST = indexAirport(loadAirport(testAirport));

/** A T1 departure out of ramp entrance 7, along A to 27's departure line: past TB and C, across 18/36 at A (hold line hAW at aH1, index 7). */
const DEP27: DrawnPath = {
  nodes: ['rb7', 'a7', 'aD', 'aTB', 'aC', 'aTC', 'aJ', 'aH1', 'r2A', 'aH2', 'aP1', 'aP2', 'aE', 'a9I', 'a9H'],
  edges: ['rb7-a7', 'a7-aD', 'aD-aTB', 'aTB-aC', 'aC-aTC', 'aTC-aJ', 'aJ-aH1', 'aH1-r2A', 'r2A-aH2', 'aH2-aP1', 'aP1-aP2', 'aP2-aE', 'aE-a9I', 'a9I-a9H'],
};
const AT_RAMP_7: RouteStart = { node: 'rb7', arrivedVia: 'rb7-l7A', terminal: 'T1' };

function said(result: SaidRoute): Extract<SaidRoute, { ok: true }> {
  if (!result.ok) throw new Error(`not said: ${result.reason} at ${result.at}`);
  return result;
}

describe('sayRoute marks at TEST', () => {
  it("says the route itself: to 27 via 7, A and A9 (27's departure line runs along A9 to its hold)", () => {
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27));
    expect(route.taxi.to).toEqual({ kind: 'runway', name: '27' });
    expect(route.taxi.via.map((v) => v.taxiway)).toEqual(['7', 'A', 'A9']);
    expect(route.instructions).toEqual([route.taxi]);
  });

  it('a hold-short mark before a taxiway junction says "hs" that taxiway, and the clearance holds exactly there', () => {
    // Index 3 is aTB, on the 200 m edge into aC, which has no hold line: "hold short of C" holds
    // 50 m short of aC, 150 m along it (3D.4; it held at aTB itself before).
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [3], crossings: [] }));
    expect(route.taxi.holdShort).toEqual([{ kind: 'taxiway', name: 'C' }]);
    expect(route.path.clearanceHolds).toEqual([{ target: { kind: 'taxiway', name: 'C' }, at: [{ index: 3, aheadM: expect.closeTo(150, 6), holdShort: null }] }]);
  });

  it('a hold-short mark at a runway hold line says "hs" that runway', () => {
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [7], crossings: [] }));
    // The end in use in TEST's west flow, as tower says it (3B.9).
    expect(route.taxi.holdShort).toEqual([{ kind: 'runway', name: '36' }]);
    expect(route.path.clearanceHolds[0]?.at.map((p) => p.index)).toContain(7);
  });

  it('a crossing mark at a runway hold line says "cross" that runway at the taxiway, after the taxi', () => {
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [], crossings: [7] }));
    expect(route.instructions).toEqual([route.taxi, { type: 'cross', runways: ['36'], at: 'A' }]);
  });

  it("can't say a hold-short where none holds, a crossing off a runway hold line, or holding short of a runway it's told to cross", () => {
    // Index 6 is aJ, before the edge to aH1: no taxiway meets A at aH1, and no hold line faces it.
    expect(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [6], crossings: [] })).toMatchObject({ ok: false, at: 6 });
    expect(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [], crossings: [6] })).toMatchObject({ ok: false, at: 6 });
    expect(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [7], crossings: [7] })).toMatchObject({ ok: false, at: 7 });
  });

  it('applied in the sim: the aircraft holds where the hold-short is marked, and has the marked crossing', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [3], crossings: [7] }));
    applyCommand(sim, { type: 'transmission', callsign: 'DAL4', instructions: route.instructions });
    expect(drainEvents(sim).filter((e) => e.type === 'unable')).toEqual([]);
    for (let i = 0; i < 6000 && !(getAircraft(sim, 'DAL4').speedMps === 0 && i > 10); i++) step(sim, 1);
    // Marked at aTB, before the 200 m edge into aC, which has no hold line: it holds 50 m short of
    // aC (3D.4; at aTB itself before).
    expect(getAircraft(sim, 'DAL4').location).toMatchObject({ kind: 'edge', from: 'aTB', distanceM: expect.closeTo(150, 6) });
    expect(sim.world.aircraft.find((a) => a.callsign === 'DAL4')?.crossings).toEqual([{ runways: ['18/36'], at: 'A' }]);
  });

});

describe('sayRoute: a drawn route that ends off a destination pulls back to its last junction (3D.4)', () => {
  const ON_B: RouteStart = { node: 'bC', arrivedVia: 'cHS-bC', terminal: null };

  it('ending on a junction, it is sent whole, holding short of the taxiway there: DEP27 to aC, limit C', () => {
    // Before 3D.4 this couldn't be said: a route had to end at a destination.
    const short: DrawnPath = { nodes: DEP27.nodes.slice(0, 5), edges: DEP27.edges.slice(0, 4) };
    const route = said(sayRoute(TEST, AT_RAMP_7, short));
    expect(route.taxi.to).toEqual({ kind: 'limit', target: { kind: 'taxiway', name: 'C' } });
    expect(route.sentTo).toBe(4);
    expect(route.path.edges).toEqual(short.edges);
  });

  it('ending mid-taxiway, it is sent up to the last junction, holding short of the taxiway it was drawn onto: B, then G to gS, sent to bF, limit G', () => {
    const drawn: DrawnPath = { nodes: ['bC', 'bE2', 'bF', 'gS'], edges: ['bC-bE2', 'bE2-bF', 'bF-gS'] };
    const route = said(sayRoute(TEST, ON_B, drawn));
    expect(route.sentTo).toBe(2);
    expect(route.taxi).toEqual({ type: 'taxi', to: { kind: 'limit', target: { kind: 'taxiway', name: 'G' } }, via: [{ taxiway: 'B', turn: null }], holdShort: [] });
    expect(route.path.edges).toEqual(drawn.edges.slice(0, 2));
  });

  it('at a junction of several taxiways, any that says it exactly will do: B to bF, where F and G meet it', () => {
    const route = said(sayRoute(TEST, ON_B, { nodes: ['bC', 'bE2', 'bF'], edges: ['bC-bE2', 'bE2-bF'] }));
    expect(route.sentTo).toBe(2);
    expect(['F', 'G']).toContain(route.taxi.to.kind === 'limit' ? route.taxi.to.target.name : null);
  });

  it('ending past a runway hold line with no junction since, it holds short of the runway: A past 18/36 to aH2, sent to aH1, limit 36', () => {
    const drawn: DrawnPath = { nodes: DEP27.nodes.slice(0, 10), edges: DEP27.edges.slice(0, 9) };
    const route = said(sayRoute(TEST, AT_RAMP_7, drawn));
    expect(route.sentTo).toBe(7);
    expect(route.taxi.to).toMatchObject({ kind: 'limit', target: { kind: 'runway' } });
  });

  it("drawn past a departure line's front onto its runway, it's a taxi to that runway (3B.9: playtest B's `taxi via G Z hs 13R`)", () => {
    const start: RouteStart = { node: 'n4068921630', arrivedVia: 'w162541291-n4068921630-n10709945044', terminal: null };
    const drawn: DrawnPath = { nodes: ['n4068921630', 'n8025529445', 'n5763789081'], edges: ['w5938318-n4068921630-n8025529445', 'w5938318-n8025529445-n5763789081'] };
    const route = said(sayRoute(KJFK, start, drawn));
    expect(route.sentTo).toBe(1);
    expect(toTerse({ type: 'transmission', callsign: 'D1', instructions: route.instructions })).toBe('D1 taxi 31L via Z');
  });

  it('drawn onto 31L at JA, a departure line since 3B.10: a taxi to 31L (named by the end in use, not 13R)', () => {
    const start: RouteStart = { node: 'n5324450221', arrivedVia: 'w5786911-n5324436613-n5324450221', terminal: null };
    const drawn: DrawnPath = { nodes: ['n5324450221', 'n8025529443', 'n5324436614'], edges: ['w551324794-n5324450221-n8025529443', 'w551324794-n8025529443-n5324436614'] };
    expect(said(sayRoute(KJFK, start, drawn)).taxi.to).toEqual({ kind: 'runway', name: '31L' });
  });

  it("with no named taxiway or runway to hold short of on the way, it can't be said", () => {
    const start: RouteStart = { node: 'aH1', arrivedVia: 'aJ-aH1', terminal: null };
    expect(sayRoute(TEST, start, { nodes: ['aH1', 'r2A'], edges: ['aH1-r2A'] })).toEqual({ ok: false, reason: 'no named taxiway or runway to hold short of on this route', at: 1 });
  });
});

describe("drawn to a departure line's front: a taxi to its runway only where that runway departs (runway-configs 3.1)", () => {
  // Along C to its hold toward 4L/22R, the front of 22R's line on C.
  const parseTaxi = (text: string): Taxi => {
    const parsed = parseTerse(`DAL1 ${text}`);
    const taxi = parsed.ok && parsed.command.type === 'transmission' ? parsed.command.instructions[0] : undefined;
    if (taxi?.type !== 'taxi') throw new Error(`'${text}' isn't a taxi`);
    return taxi;
  };
  const drawnOnC = (configuration: string) => {
    const index = indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), configuration));
    const start = { node: 'n45295088', arrivedVia: 'w5823300-n46558845-n45295088', terminal: null };
    const path = resolveRoute(index, parseTaxi('taxi via C hs 22R'), start);
    if (path.type !== 'path') throw new Error(`no path: ${JSON.stringify(path)}`);
    return said(sayRoute(index, start, { nodes: path.nodes, edges: path.edges })).taxi.to;
  };

  it('in the 31s, a hold short of 4L/22R there (said 4L, the end in use there); in 22L-22R, a taxi to 22R', () => {
    expect(drawnOnC('31s')).toEqual({ kind: 'limit', target: { kind: 'runway', name: '4L' } });
    expect(drawnOnC('22L-22R')).toEqual({ kind: 'runway', name: '22R' });
  });
});

describe('an open taxi at KJFK: a 31R arrival staged on the ring road, then routed on to T4 (3D.4)', () => {
  const exit = KJFK.airport.runwayExits.find((x) => x.id === 'x31R-U1790');
  const exitEdge = exit && KJFK.edges.get(exit.edge);
  if (!exit || !exitEdge) throw new Error('no 31R exit U1790');
  // Off 31R at U1790, onto W: where tower sends 31R arrivals first (3A.13).
  const OFF_U1790: RouteStart = { node: otherEnd(exitEdge, exit.node), arrivedVia: exit.edge, terminal: 'T4' };
  const handoff = KJFK.airport.rampHandoffs.find((h) => h.name === 'G' && (h.terminals ?? []).includes('T4'));
  if (!handoff) throw new Error("no T4 ramp entrance G");

  function run(instructions: Transmission['instructions']) {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', role: 'arrival', terminal: 'T4', at: { kind: 'node', node: OFF_U1790.node, arrivedVia: OFF_U1790.arrivedVia } });
    applyCommand(sim, { type: 'transmission', callsign: 'DAL4', instructions });
    expect(drainEvents(sim).filter((e) => e.type === 'unable' || e.type === 'ambiguous')).toEqual([]);
    let arrived: unknown[] = [];
    for (let i = 0; i < 6000 && arrived.length === 0; i++) {
      step(sim, 1);
      arrived = drainEvents(sim).filter((e) => e.type === 'arrived');
    }
    return { sim, arrived };
  }

  function onward(sim: ReturnType<typeof createSim>): void {
    const tell = (text: string) => {
      const parsed = parseTerse(text);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
    };
    tell('DAL4 continue');
    expect(drainEvents(sim)).toMatchObject([{ type: 'unable', reason: 'holding short of F: no further clearance' }]);
    tell('DAL4 taxi ramp T4 via A R:G');
    expect(drainEvents(sim).filter((e) => e.type === 'unable' || e.type === 'ambiguous')).toEqual([]);
    let arrived: unknown[] = [];
    for (let i = 0; i < 6000 && arrived.length === 0; i++) {
      step(sim, 1);
      arrived = drainEvents(sim).filter((e) => e.type === 'arrived');
    }
    expect(arrived).toMatchObject([{ destination: { kind: 'ramp', terminal: 'T4', rampHandoff: handoff?.id } }]);
  }

  it('typed: "taxi via W L:B R:DA L:A hs F" holds it on A short of F, awaiting instructions; "continue" is refused; then "taxi ramp T4 via A R:G"', () => {
    const parsed = parseTerse('DAL4 taxi via W L:B R:DA L:A hs F');
    if (!parsed.ok || parsed.command.type !== 'transmission') throw new Error('not a transmission');
    const { sim, arrived } = run(parsed.command.instructions);
    expect(arrived).toMatchObject([{ callsign: 'DAL4', destination: { kind: 'limit', target: { kind: 'taxiway', name: 'F' } } }]);
    expect(getAircraft(sim, 'DAL4').status).toBe('arrived');
    onward(sim);
  });

  it('drawn past F along A, to a node that is no junction: sent to F, the same clearance as typed', () => {
    const found = findRoute(KJFK, OFF_U1790, { kind: 'ramp', terminal: 'T4', handoff: handoff.id }, null);
    if (!found) throw new Error('no route to T4 at G');
    // The bot's path along A: F meets it at node 9, G at 11; node 10 is on A alone.
    const nodes = found.path.nodes.slice(0, 11);
    const said = sayRoute(KJFK, OFF_U1790, { nodes, edges: found.path.edges.slice(0, 10) });
    if (!said.ok) throw new Error(said.reason);
    expect(said.sentTo).toBe(9);
    // Turns only where needed (3A.1), so not the bot's "W L:B R:DA L:A"; the same path.
    expect(toTerse({ type: 'transmission', callsign: 'DAL4', instructions: said.instructions })).toBe('DAL4 taxi via W B DA A hs F');
    const typed = parseTerse('DAL4 taxi via W L:B R:DA L:A hs F');
    const [taxi] = typed.ok && typed.command.type === 'transmission' ? typed.command.instructions : [];
    if (taxi?.type !== 'taxi') throw new Error('not a taxi');
    expect(resolveRoute(KJFK, taxi, OFF_U1790)).toMatchObject({ type: 'path', edges: said.path.edges });
    const { sim, arrived } = run(said.instructions);
    expect(arrived).toMatchObject([{ destination: { kind: 'limit' } }]);
    onward(sim);
  });
});
