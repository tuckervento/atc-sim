// Saying a drawn route (3A.1): the command for a drawn path must resolve, through the sim's own
// resolver, to exactly the drawn edges.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { edgesAt, indexAirport, otherEnd } from '../airport/graph.ts';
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

/** Every goal a drawn route can end at: each departure line's runway, each arrival entrance, each holding area. */
function goals(): RouteGoal[] {
  const a = KJFK.airport;
  return [
    ...a.departureLines.map((l): RouteGoal => ({ kind: 'runway', end: l.runwayEnd })),
    ...a.rampHandoffs.filter((h) => h.use !== 'departures').flatMap((h) => (h.terminals ?? []).slice(0, 1).map((t): RouteGoal => ({ kind: 'ramp', terminal: t, handoff: h.id }))),
    ...a.holdingAreas.map((h): RouteGoal => ({ kind: 'holding', area: h.id })),
  ];
}

/** Departures at each entrance off each ramp lane, arrivals off each configured exit, and 30 seeded mid-taxiway starts. */
function starts(): { label: string; start: RouteStart }[] {
  const out: { label: string; start: RouteStart }[] = [];
  for (const h of KJFK.airport.rampHandoffs.filter((h) => h.use !== 'arrivals')) {
    for (const lane of edgesAt(KJFK, h.node).filter((e) => e.kind === 'rampLane')) {
      out.push({ label: `departure ${h.name} (${lane.id})`, start: { node: h.node, arrivedVia: lane.id, terminal: h.terminals?.[0] ?? null } });
    }
  }
  for (const exit of configuredExits(KJFK)) {
    const edge = KJFK.edges.get(exit.edge);
    // Off the runway: at the exit edge's far end, having come along it.
    if (edge) out.push({ label: `arrival ${exit.id}`, start: { node: otherEnd(edge, exit.node), arrivedVia: exit.edge, terminal: null } });
  }
  const taxiways = [...KJFK.edges.values()].filter((e) => e.kind === 'taxiway' && e.name !== undefined && e.closed === undefined);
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

let cached: BotCase[] | null = null;

/** Every path the bot finds from `starts()` to `goals()`, and what sayRoute says for it. Computed once. */
function botCases(): BotCase[] {
  if (cached) return cached;
  cached = [];
  for (const { label, start } of starts()) {
    for (const goal of goals()) {
      const begin = { ...start, terminal: goal.kind === 'ramp' ? goal.terminal : start.terminal };
      const found = findRoute(KJFK, begin, goal, null);
      if (!found) continue;
      const drawn: DrawnPath = { nodes: found.path.nodes, edges: found.path.edges };
      cached.push({ label: `${label} → ${JSON.stringify(goal)} (bot: ${found.via})`, start: begin, drawn, said: sayRoute(KJFK, begin, drawn) });
    }
  }
  return cached;
}

const viaOf = (taxi: Taxi) => taxi.via.map((v) => `${v.turn === null ? '' : v.turn === 'left' ? 'L:' : 'R:'}${v.taxiway}`).join(' ');

describe('sayRoute at KJFK', () => {
  it('says every path the bot finds, and the clearance resolves to exactly the drawn edges', () => {
    const failures: string[] = [];
    const cases = botCases();
    for (const { label, start, drawn, said } of cases) {
      if (!said.ok) {
        failures.push(`${label}: ${said.reason} at ${said.at}`);
        continue;
      }
      const again = resolveRoute(KJFK, said.taxi, start);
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

  it('on 500 seeded random paths (a random walk, then the bot to a random goal): anything it says resolves to exactly the drawn edges', () => {
    const random = rng(7);
    const pick = <T>(xs: readonly T[]): T | undefined => xs[Math.floor(random() * xs.length)];
    const taxiways = [...KJFK.edges.values()].filter((e) => e.kind === 'taxiway' && e.name !== undefined && e.closed === undefined);
    const all = goals();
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
        const next = pick(edgesAt(KJFK, at).filter((e) => e.kind === 'taxiway' && e.closed === undefined && e.id !== came && !edges.includes(e.id)));
        if (!next) break;
        edges.push(next.id);
        nodes.push(otherEnd(next, at));
      }
      const goal = pick(all);
      if (!goal) throw new Error('no goals');
      const terminal = goal.kind === 'ramp' ? goal.terminal : null;
      const from: RouteStart = { node: nodes.at(-1) ?? start.node, arrivedVia: edges.at(-1) ?? start.arrivedVia, terminal };
      const rest = findRoute(KJFK, from, goal, null);
      if (!rest || rest.path.edges.some((e) => edges.includes(e))) continue;
      walked++;
      const drawn: DrawnPath = { nodes: [...nodes, ...rest.path.nodes.slice(1)], edges: [...edges, ...rest.path.edges] };
      const result = sayRoute(KJFK, { ...start, terminal }, drawn);
      const label = `from ${first.id}, ${drawn.edges.map((e) => KJFK.edges.get(e)?.name ?? '·').join(' ')}`;
      if (!result.ok) {
        if (result.at < 0 || result.at >= drawn.nodes.length) failures.push(`${label}: at ${result.at} is off the path`);
        continue;
      }
      said++;
      const again = resolveRoute(KJFK, result.taxi, { ...start, terminal });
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
    // Index 3 is aTB, before the edge into aC: where "hold short of C" holds.
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [3], crossings: [] }));
    expect(route.taxi.holdShort).toEqual([{ kind: 'taxiway', name: 'C' }]);
    expect(route.path.clearanceHolds).toEqual([{ target: { kind: 'taxiway', name: 'C' }, at: [{ index: 3, holdShort: null }] }]);
  });

  it('a hold-short mark at a runway hold line says "hs" that runway', () => {
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [7], crossings: [] }));
    expect(route.taxi.holdShort).toEqual([{ kind: 'runway', name: '18' }]);
    expect(route.path.clearanceHolds[0]?.at.map((p) => p.index)).toContain(7);
  });

  it('a crossing mark at a runway hold line says "cross" that runway at the taxiway, after the taxi', () => {
    const route = said(sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [], crossings: [7] }));
    expect(route.instructions).toEqual([route.taxi, { type: 'cross', runways: ['18'], at: 'A' }]);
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
    expect(getAircraft(sim, 'DAL4').location).toMatchObject({ kind: 'node', node: 'aTB' });
    expect(sim.world.aircraft.find((a) => a.callsign === 'DAL4')?.crossings).toEqual([{ runways: ['18/36'], at: 'A' }]);
  });

  it("can't say a route that ends mid-taxiway: it ends at a runway, a ramp entrance, a holding area or a hangar", () => {
    const short: DrawnPath = { nodes: DEP27.nodes.slice(0, 5), edges: DEP27.edges.slice(0, 4) };
    expect(sayRoute(TEST, AT_RAMP_7, short)).toMatchObject({ ok: false, at: 4 });
  });
});
