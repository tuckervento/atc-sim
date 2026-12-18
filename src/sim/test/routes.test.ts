// The test bot's routes at KJFK (PLAN 1.14): every departure from each ramp entrance to each
// 31s departure line, and every arrival from each 31s exit to each entrance of each terminal,
// keeping the one-way flows (flows.ts), as the sim's own resolver follows them.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { edgesAt, indexAirport, withConfiguration, type AirportIndex } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import type { RunwayExit } from '../../airport/types.ts';
import { resolveRoute, type RoutePath, type RouteStart } from '../route.ts';
import { addAircraft, createSim, drainEvents, step } from '../sim.ts';
import { parseTerse } from '../terse.ts';
import { configuredExits, flowRules, type FlowRules } from './flows.ts';
import { KJFK_FLOWS } from './kjfk-flows.ts';
import { findRoute, goalText, routeStart, type RouteGoal } from './routes.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
const EXITS = configuredExits(KJFK);
const RULES = flowRules(KJFK, KJFK_FLOWS, EXITS);
/** The rules with no exceptions: what a route breaks, if anything, to get out of T7's VA. */
const STRICT = flowRules(KJFK, { ...KJFK_FLOWS, exceptions: [] }, EXITS);
const EXCEPTION = KJFK_FLOWS.exceptions.map((x) => x.edge);

/** Each runway the path crosses, once per crossing (a runway hold it passes going in). */
function crossings(path: RoutePath): string[] {
  return path.holdShorts.filter((h) => h.kind === 'runway').flatMap((h) => h.runways);
}

function compliant(index: AirportIndex, rules: FlowRules, path: RoutePath): boolean {
  return path.edges.every((e, i) => rules.allowed(e, path.nodes[i] ?? ''));
}

/** A departure checking in at ramp entrance `name`, along the ramp lane `lane` into it. */
function departureStart(name: string, lane: string): RouteStart {
  const handoff = KJFK.airport.rampHandoffs.find((h) => h.name === name);
  if (!handoff) throw new Error(`no entrance ${name}`);
  return { node: handoff.node, arrivedVia: lane, terminal: handoff.terminals?.[0] ?? null };
}

describe('KJFK departure routes, keeping the flows', () => {
  it('T4 KF to 31L: resolves, keeps the flows, crosses 4L/22R once', () => {
    const handoff = KJFK.airport.rampHandoffs.find((h) => h.name === 'KF');
    const lane = handoff && edgesAt(KJFK, handoff.node).find((e) => e.kind === 'rampLane');
    if (!lane) throw new Error('KF has no ramp lane');
    const found = findRoute(KJFK, departureStart('KF', lane.id), { kind: 'runway', end: '31L' }, RULES);
    console.info('T4 KF → 31L:', found?.via);
    expect(found).not.toBeNull();
    if (!found) return;
    expect(compliant(KJFK, RULES, found.path)).toBe(true);
    expect(crossings(found.path)).toEqual(['4L/22R']);
    expect(found.path.destination).toMatchObject({ kind: 'runway', runwayEnd: '31L' });
  });

  it("4s-31L: to 31L, the end's first line (K4's); to a line named, that line (runway-configs 3.6, for the bot's overflow)", () => {
    const index = indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-31L'));
    const rules = flowRules(index, KJFK_FLOWS, configuredExits(index));
    const handoff = index.airport.rampHandoffs.find((h) => h.name === 'KG');
    const lane = handoff && edgesAt(index, handoff.node).find((e) => e.kind === 'rampLane');
    if (!handoff || !lane) throw new Error('KG has no ramp lane');
    const start = { node: handoff.node, arrivedVia: lane.id, terminal: 'T4' };
    const line = (goal: RouteGoal) => {
      const found = findRoute(index, start, goal, rules);
      return found?.path.destination.kind === 'runway' ? found.path.destination.departureLine : null;
    };
    expect(line({ kind: 'runway', end: '31L' })).toBe('line31L-K4');
    expect(line({ kind: 'runway', end: '31L', line: 'line31L-KD' })).toBe('line31L-KD');
    expect(line({ kind: 'runway', end: '31L', line: 'line31L-KE' })).toBe('line31L-KE');
    expect(() => findRoute(index, start, { kind: 'runway', end: '31L', line: 'line31L-Z' }, rules)).toThrow(/line31L-Z/);
  });
});

/**
 * Where tower leaves an arrival of `type` sent off at `exit`: the 31s with only that exit for its
 * runway end, one arrival from 3 km out, its place once tower hands it to ground. null if tower
 * can't send `type` there (no braking in its range reaches it).
 */
function arrivalStart(exit: RunwayExit, type: 'B77W' | 'A320'): RouteStart | null {
  const [config] = kjfkOverrides.configurations.add;
  if (!config) throw new Error('KJFK has no configuration');
  const runways = config.runways.map((r) => (r.end === exit.runwayEnd ? { ...r, arrivalExits: [exit.id], exitOrder: undefined } : r));
  const sim = createSim(indexAirport(loadAirport(kjfkBase, { ...kjfkOverrides, configurations: { add: [{ ...config, runways }] } })), { seed: 1 });
  try {
    addAircraft(sim, { callsign: 'ARR1', type, at: { kind: 'final', runwayEnd: exit.runwayEnd, distanceM: 3000 } });
  } catch {
    return null;
  }
  for (let t = 0; t < 3000; t++) {
    step(sim, 1);
    if (drainEvents(sim).some((e) => e.type === 'clear-of-runway')) {
      const ac = sim.world.aircraft.find((a) => a.callsign === 'ARR1');
      if (!ac) throw new Error(`${exit.id}: ARR1 is gone`);
      return { ...routeStart(ac), terminal: null };
    }
  }
  throw new Error(`${exit.id}: ${type} never cleared the runway`);
}

/** Whether `node` lies on the far side of 13L/31R from the central terminal area (about (8, 179)). */
function northOf31R(node: string): boolean {
  const ref = (d: string) => {
    const end = KJFK.runwayEnds.get(d);
    const n = end && KJFK.nodes.get(end.end.node);
    if (!n) throw new Error(d);
    return n;
  };
  const [a, b, p] = [ref('13L'), ref('31R'), KJFK.nodes.get(node)];
  if (!p) throw new Error(node);
  const side = (x: number, y: number) => Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x));
  return side(p.x, p.y) !== side(8, 179);
}

describe('the KJFK route table (1.14): every departure and arrival the bot will route', () => {
  it('departures: each entrance and ramp lane into it, to 31L and 31R, keep the flows, cross 4L/22R once and never the 31s', () => {
    const failures: string[] = [];
    const table: string[] = [];
    for (const handoff of KJFK.airport.rampHandoffs.filter((h) => h.use !== 'arrivals')) {
      for (const lane of edgesAt(KJFK, handoff.node).filter((e) => e.kind === 'rampLane')) {
        for (const end of ['31L', '31R']) {
          const label = `${handoff.terminals?.join(',') ?? '?'} ${handoff.name} (${lane.id}) → ${end}`;
          const found = findRoute(KJFK, departureStart(handoff.name, lane.id), { kind: 'runway', end }, RULES);
          if (!found) {
            failures.push(`${label}: no route`);
            continue;
          }
          table.push(`${label}: ${found.via} (${Math.round(found.lengthM)} m)`);
          const crossed = crossings(found.path);
          if (!compliant(KJFK, RULES, found.path)) failures.push(`${label}: breaks the flows`);
          if (crossed.join() !== '4L/22R') failures.push(`${label}: crosses [${crossed.join(', ')}]`);
          const broken = found.path.edges.filter((e, i) => !STRICT.allowed(e, found.path.nodes[i] ?? ''));
          if (handoff.name === 'VA' ? broken.some((e) => !EXCEPTION.includes(e)) : broken.length > 0) failures.push(`${label}: uses the VA exception`);
        }
      }
    }
    console.info(`KJFK departure routes (${table.length}):\n${table.join('\n')}`);
    if (failures.length > 0) console.info(`KJFK departure failures (${failures.length}):\n${failures.join('\n')}`);
    expect(failures).toEqual([]);
  });

  // U2 and U3 leave an arrival with 31R between it and every terminal, and their stop's only way
  // on crosses it too: out, then back. Tower uses them only when no nearer exit is clear, and Q
  // keeps them (2026-11-17: a pain for the pilot, but only when it must be).
  const TWICE = new Set(['x31R-U2', 'x31R-U3']);

  it("arrivals: from where tower leaves a B77W and an A320 at each 31s exit, to each entrance of each terminal, keep the flows; only 31R's north side crosses 31R, once (twice from U2 and U3)", () => {
    const failures: string[] = [];
    const table: string[] = [];
    const skipped: string[] = [];
    for (const exit of EXITS) {
      for (const type of ['B77W', 'A320'] as const) {
        const start = arrivalStart(exit, type);
        if (start === null) {
          skipped.push(`${exit.id} ${type}`);
          continue;
        }
        const north = exit.runwayEnd === '31R' && northOf31R(start.node);
        for (const terminal of KJFK.airport.terminals) {
          for (const handoff of KJFK.airport.rampHandoffs.filter((h) => h.terminals?.includes(terminal.id))) {
            const label = `${exit.id} ${type} → ${terminal.id} ${handoff.name}`;
            const found = findRoute(KJFK, { ...start, terminal: terminal.id }, { kind: 'ramp', terminal: terminal.id, handoff: handoff.id }, RULES);
            if (!found) {
              failures.push(`${label}: no route`);
              continue;
            }
            table.push(`${label}: ${found.via} (${Math.round(found.lengthM)} m)`);
            const crossed = crossings(found.path);
            if (!compliant(KJFK, RULES, found.path)) failures.push(`${label}: breaks the flows`);
            const expected = TWICE.has(exit.id) ? '13L/31R,13L/31R' : north ? '13L/31R' : '';
            if (crossed.join() !== expected) failures.push(`${label}: crosses [${crossed.join(', ')}]${north ? ' (north of 31R)' : ''}`);
          }
        }
      }
    }
    console.info(`KJFK arrival routes (${table.length}; tower can't send ${skipped.join(', ') || 'none'}):\n${table.join('\n')}`);
    if (failures.length > 0) console.info(`KJFK arrival failures (${failures.length}):\n${failures.join('\n')}`);
    expect(failures).toEqual([]);
  }, 120_000);
});

/** The terse destination for a holding area: "pad KILO", "penalty", "hardstand". */
function holdingText(kind: string, name: string): string {
  if (kind === 'pad') return `pad ${name.split(' ')[0]?.toUpperCase()}`;
  return kind === 'penaltyBox' ? 'penalty' : 'hardstand';
}

describe('KJFK holding areas: every spot can be left (1.14: nothing reverses)', () => {
  // The bot holds an arrival on a spot only while no gate is free, then taxis it on to one; a
  // spot it couldn't leave would strand it. Arrivals come the way an aircraft really does: along
  // another taxiway, turning onto the area's entrance where the two meet, either way along it.
  it("from each spot, as the resolver brings an aircraft to it by each entrance, to each of every terminal's entrances", () => {
    const failures: string[] = [];
    let checked = 0;
    for (const area of KJFK.airport.holdingAreas) {
      const arrivals = new Map<string, RouteStart>();
      for (const name of area.entrances ?? []) {
        for (const edge of KJFK.airport.edges.filter((e) => e.name === name)) {
          for (const node of [edge.from, edge.to]) {
            for (const along of edgesAt(KJFK, node).filter((e) => e.kind === 'taxiway' && e.name !== undefined && e.name !== name)) {
              const taxi = parseTerse(`TST1 taxi ${holdingText(area.kind, area.name)} via ${name}`);
              if (!taxi.ok || taxi.command.type !== 'transmission') throw new Error(`bad taxi for ${area.id}`);
              const [instruction] = taxi.command.instructions;
              if (instruction?.type !== 'taxi') throw new Error('not a taxi');
              const r = resolveRoute(KJFK, instruction, { node, arrivedVia: along.id, terminal: null });
              if (r.type !== 'path' || r.destination.kind === 'runway' || r.destination.kind === 'ramp') continue;
              const [spot, last] = [r.nodes.at(-1), r.edges.at(-1)];
              if (spot !== undefined && last !== undefined) arrivals.set(`${spot}|${last}`, { node: spot, arrivedVia: last, terminal: null });
            }
          }
        }
      }
      for (const start of arrivals.values()) {
        const goals: [string, RouteGoal][] = [];
        for (const h of KJFK.airport.rampHandoffs) for (const t of h.terminals ?? []) goals.push([`${t} ${h.name}`, { kind: 'ramp', terminal: t, handoff: h.id }]);
        const missing = goals.filter(([, goal]) => !findRoute(KJFK, { ...start, terminal: goal.kind === 'ramp' ? goal.terminal : null }, goal, RULES)).map(([label]) => label);
        checked++;
        if (missing.length > 0) failures.push(`${area.id} ${start.node} (arrived by ${start.arrivedVia}): no way to ${missing.join(', ')}`);
      }
    }
    console.info(`KJFK holding-spot arrivals checked: ${checked}`);
    expect(checked).toBeGreaterThanOrEqual(KJFK.airport.holdingAreas.length);
    expect(failures).toEqual([]);
  }, 120_000);
});

describe('KJFK holding areas as a route goal (1.14: no gate yet)', () => {
  // The bot sends an arrival with no gate to a free area it can reach; not every area is
  // reachable from every exit (from 31L's MC, Q only goes east), so each must be from some exit.
  it('each holding area, by name, from where tower leaves an arrival at some 31s exit, keeping the flows', () => {
    const reached: Record<string, string | null> = {};
    for (const area of KJFK.airport.holdingAreas) {
      reached[area.id] = null;
      for (const exit of EXITS) {
        const start = arrivalStart(exit, 'A320');
        if (start === null) continue;
        const found = findRoute(KJFK, start, { kind: 'holding', area: area.id }, RULES);
        if (!found) continue;
        expect(found.path.destination, area.id).toMatchObject({ holdingArea: area.id });
        expect(compliant(KJFK, RULES, found.path), area.id).toBe(true);
        reached[area.id] = `${exit.id}: ${found.via}`;
        break;
      }
    }
    console.info(`KJFK holding areas as goals: ${JSON.stringify(reached)}`);
    expect(Object.entries(reached).filter(([, how]) => how === null).map(([id]) => id)).toEqual([]);
  }, 120_000);
});

describe("a holding area's name in a taxi (1.14, TEST)", () => {
  it("leaves out a name the syntax can't take (TEST's hardstand is named 'hardstand', a destination word): unnamed, the only one of its kind", () => {
    const test = indexAirport(loadAirport(testAirport));
    expect(goalText(test, { kind: 'holding', area: 'hardstand' })).toBe('hardstand');
    expect(goalText(test, { kind: 'holding', area: 'padNorth' })).toBe('pad padNorth');
    expect(parseTerse(`DAL1 taxi ${goalText(test, { kind: 'holding', area: 'hardstand' })} via G`).ok).toBe(true);
  });
});
