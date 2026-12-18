// Route resolution on KJFK (base plus overrides, as the app loads it), for the junctions Q's
// manual run couldn't route through (investigations/route-retries-q-run.md).

import { describe, expect, it } from 'vitest';
import kjfkAirport from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { edgeLength, edgesAt, indexAirport, junctionName, otherEnd, withConfiguration } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import type { Taxi } from './commands.ts';
import { LOOK_AHEAD_M, resolveRoute, turnPicks, type RoutePath, type RouteResult } from './route.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step } from './sim.ts';
import { parseTerse } from './terse.ts';
import { buildTrack, placeOf } from './track.ts';
import { configuredExits, flowRules } from './test/flows.ts';
import { KJFK_FLOWS } from './test/kjfk-flows.ts';
import { findRoute, viaText } from './test/routes.ts';

const KJFK = indexAirport(loadAirport(kjfkAirport, kjfkOverrides));

function taxi(text: string): Taxi {
  const result = parseTerse(`TST1 ${text}`);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  const [instruction] = result.command.type === 'transmission' ? result.command.instructions : [];
  if (instruction?.type !== 'taxi') throw new Error(`'${text}' is not a taxi instruction`);
  return instruction;
}

/** The edge joining two nodes. */
function edge(a: string, b: string): string {
  const found = edgesAt(KJFK, a).find((e) => otherEnd(e, a) === b);
  if (!found) throw new Error(`no edge ${a}–${b}`);
  return found.id;
}

/** `text` from `node`, having arrived along the edge from `from`, for a T-terminal aircraft. */
function route(text: string, node: string, from: string, terminal: string): RouteResult {
  return resolveRoute(KJFK, taxi(text), { node, arrivedVia: edge(from, node), terminal });
}

/** The sharpest bend along `path`, coming into its start from `from`, degrees. */
function sharpestDeg(from: string, path: RoutePath): number {
  const track = buildTrack(KJFK, [from, ...path.nodes], [edge(from, path.nodes[0] ?? ''), ...path.edges]);
  return Math.max(0, ...track.bends.map((b) => b.deflectionDeg));
}

function pathOf(result: RouteResult): RoutePath {
  if (result.type !== 'path') throw new Error(`expected a path, got ${JSON.stringify(result)}`);
  return result;
}

describe('straight on is neither left nor right', () => {
  // P meets B and MB at n45349123. Along P from the north-west, one way along B carries
  // straight on (to n4057465067, about 1° left), the other turns sharply back left (to
  // n45345623). Both count as left today, so no route on B can be written from here.
  const [junction, alongP, straight, sharpLeft] = ['n45349123', 'n12776366538', 'n4057465067', 'n45345623'];

  it('AMX4220 at P/B/MB: no turn goes straight on, L: takes the sharp left, R: is unable', () => {
    expect(pathOf(route('taxi ramp via B LA R:A KG', junction, alongP, 'T4')).nodes[1]).toBe(straight);
    expect(pathOf(route('taxi ramp via L:B LA R:A KG', junction, alongP, 'T4')).nodes[1]).toBe(sharpLeft);
    expect(route('taxi ramp via R:B LA R:A KG', junction, alongP, 'T4')).toMatchObject({ type: 'unable' });
  });

  it('AMX4220 at Q/MB/A: the same, along Q (A straight on about 2° left, or back 123° left)', () => {
    const [qA, alongQ] = ['n1743999301', 'n45345623'];
    expect(pathOf(route('taxi ramp via A KG', qA, alongQ, 'T4')).nodes[1]).toBe('n1743722044');
    expect(pathOf(route('taxi ramp via L:A KG', qA, alongQ, 'T4')).nodes[1]).toBe('n1743722028');
    expect(route('taxi ramp via R:A KG', qA, alongQ, 'T4')).toMatchObject({ type: 'unable' });
  });
});

/**
 * Left as they are (Q, 2026-11-16): two ways through unnamed connectors with the same pick, at
 * nodes on unnamed edges only, so met only before a route's first taxiway (an unnamed exit or
 * lead-out). At C6 and DB the ways share their connector and part at its far end; at G they're
 * two gentle fillets on the same side. No rule tried tells them apart without breaking natural
 * phrasing (investigations/route-retries-q-run.md).
 */
const KNOWN_CONNECTOR_CLASHES = new Set(['n4058789602 onto G', 'n4452051911 onto C6', 'n8025529398 onto DB']);

describe('every KJFK junction: each way onto a taxiway can be picked', () => {
  it('no two ways onto a taxiway share a pick (left, right or straight on), directly or through a connector', () => {
    const clashes: string[] = [];
    for (const node of KJFK.nodes.keys()) {
      const here = edgesAt(KJFK, node).filter((e) => e.kind === 'taxiway' && !e.closed);
      const names = new Set(here.flatMap((e) => (e.name === undefined ? [] : [e.name])));
      for (const arrived of here) {
        // Onto every other taxiway met here, or reached from here through a connector.
        const targets = new Set(names);
        for (const e of edgesAt(KJFK, node)) if (e.name === undefined) for (const f of edgesAt(KJFK, otherEnd(e, node))) if (f.name !== undefined) targets.add(f.name);
        for (const name of targets) {
          if (name === arrived.name) continue;
          const ways = turnPicks(KJFK, node, arrived.id, name);
          const picks = ways.map((w) => w.pick);
          if (new Set(picks).size < picks.length) {
            const detail = ways.map((w) => `${w.pick} by ${w.edges.length - 1} connector edge(s), turns ${w.turnsDeg.join('/')}°`).join('; ');
            if (!KNOWN_CONNECTOR_CLASHES.has(`${node} onto ${name}`)) clashes.push(`${node} along ${arrived.id} onto ${name}: ${detail}`);
          }
        }
      }
    }
    expect(clashes).toEqual([]);
  });
});

describe('a taxiway that forks into same-named branches', () => {
  // U runs from U1 to n9328929569, where it forks: one branch meets A at n1743805056, the other
  // at n1743805057, west of it. A1 starts on A 24 m east of n1743805056. ICE6492 (Q's run) was
  // on C1; no route along U onto A could be written.
  const [c1u1, alongC1, fork, eastEnd, westEnd] = ['n45293435', 'n4066683376', 'n9328929569', 'n1743805056', 'n1743805057'];
  const after = (path: RoutePath, node: string) => path.nodes[path.nodes.indexOf(node) + 1];

  it('ICE6492: left onto A (east, to A1) takes the branch built for it', () => {
    const path = pathOf(route('taxi ramp via U1 L:U L:A A1', c1u1, alongC1, 'T7'));
    expect(after(path, fork)).toBe(eastEnd);
  });

  it('ICE6492: right onto A (west) takes the other branch', () => {
    const path = pathOf(route('taxi ramp via U1 L:U R:A A1', c1u1, alongC1, 'T7'));
    expect(after(path, fork)).toBe(westEnd);
  });

  it('with no turn onto A, where both ways along A complete the route, it takes the clearly shorter one (P.6, Q 2026-11-23; it asked which way before)', () => {
    // A1 is 24 m one way along A and about 6 km the other: at least CLEARLY_SHORTER (3×) apart.
    expect(route('taxi ramp via U1 L:U A A1', c1u1, alongC1, 'T7')).toMatchObject({ type: 'path', destination: { kind: 'ramp', terminal: 'T7' } });
  });
});

/**
 * At every KJFK fork (a node with three or more edges of one taxiway's name), coming in along
 * each of them: the ways onto each other taxiway Y at the first junction with Y along each
 * branch, all branches together, with their picks. `fork` false: as if there were no fork rule.
 */
function forkPicks(fork: boolean): { at: string; picks: string[] }[] {
  const found: { at: string; picks: string[] }[] = [];
  for (const node of KJFK.nodes.keys()) {
    const byName = new Map<string, ReturnType<typeof edgesAt>>();
    for (const e of edgesAt(KJFK, node)) if (e.kind === 'taxiway' && e.name !== undefined && !e.closed) byName.set(e.name, [...(byName.get(e.name) ?? []), e]);
    for (const [name, edges] of byName) {
      if (edges.length < 3) continue;
      for (const arrived of edges) {
        const onto = new Map<string, string[]>();
        for (const branch of edges.filter((e) => e.id !== arrived.id)) {
          const seen = new Set<string>();
          let [at, last, walked] = [otherEnd(branch, node), branch, 0];
          for (let hops = 0; hops < 50; hops++) {
            const others = new Set<string>();
            for (const e of edgesAt(KJFK, at)) {
              if (e.name !== undefined && e.name !== name) others.add(e.name);
              if (e.name === undefined && e.kind === 'taxiway') for (const f of edgesAt(KJFK, otherEnd(e, at))) if (f.name !== undefined && f.name !== name) others.add(f.name);
            }
            for (const y of others) {
              if (seen.has(y)) continue;
              const ways = turnPicks(KJFK, at, last.id, y, fork ? { node, arrivedVia: arrived.id } : null);
              if (ways.length === 0) continue;
              seen.add(y);
              onto.set(y, [...(onto.get(y) ?? []), ...ways.map((w) => w.pick)]);
            }
            const on = edgesAt(KJFK, at).filter((e) => e.name === name && e.id !== last.id);
            const [nextEdge] = on;
            if (on.length !== 1 || !nextEdge || walked > 400) break;
            walked += 1;
            [at, last] = [otherEnd(nextEdge, at), nextEdge];
          }
        }
        for (const [y, picks] of onto) found.push({ at: `${node} along ${name} (${arrived.id}) onto ${y}`, picks });
      }
    }
  }
  return found;
}

describe('every KJFK fork: each way onto the next taxiway can be picked', () => {
  it('no two ways onto a taxiway after a fork share a pick, over all its branches, but for Q1 onto Q', () => {
    // Q1's two branches both turn left onto Q, south-east: one 51 m on, where it ends square on Q
    // (90.02°), one 306 m round, past gentleSides' reach. No route has to tell them apart: both go
    // the same way along Q, and the near one is clearly shorter (runway-configs 1.3).
    const clashes = forkPicks(true).filter(({ picks }) => new Set(picks).size < picks.length);
    expect(clashes.map(({ at, picks }) => `${at}: ${picks.join(', ')}`)).toEqual(['n5324436599 along Q1 (x14-Q1-n5324436599-x14-qJ954) onto Q: left, right, left']);
  });
});

describe('reasons name places as a player finds them, never by id', () => {
  it('no unable reason, over routes from every KJFK junction onto every taxiway met there, contains a node, edge or hold-short id', () => {
    const ids = new Set([...KJFK.nodes.keys(), ...KJFK.edges.keys(), ...KJFK.airport.holdShorts.map((h) => h.id)]);
    const leaks = new Set<string>();
    let reasons = 0;
    for (const node of KJFK.nodes.keys()) {
      const here = edgesAt(KJFK, node).filter((e) => e.kind === 'taxiway' && !e.closed);
      const names = [...new Set(here.flatMap((e) => (e.name === undefined ? [] : [e.name])))];
      if (names.length < 2) continue;
      for (const arrived of here) {
        for (const name of names) {
          if (name === arrived.name) continue;
          for (const turn of ['', 'L:', 'R:']) {
            const result = resolveRoute(KJFK, taxi(`taxi ramp via ${turn}${name}`), { node, arrivedVia: arrived.id, terminal: 'T4' });
            if (result.type !== 'unable') continue;
            reasons++;
            for (const token of result.reason.split(/[\s,()/:]+/)) if (ids.has(token)) leaks.add(result.reason);
          }
        }
      }
    }
    expect(reasons).toBeGreaterThan(1000);
    expect([...leaks]).toEqual([]);
  });
});

describe('ramp entrances: all take arrivals, the arrival-marked ones first', () => {
  it("WJA7466 (Q's run): an arrival for T4 can be taken in at G, an exit marked for departures, when the route goes there", () => {
    // B meets G at n45377378. Before, G was no entrance for an arrival: "G doesn't lead to a ramp
    // entrance for T4". KG and A10, marked for arrivals, aren't reached along G.
    const [bG, alongB] = ['n45377378', 'n4058789613'];
    expect(pathOf(route('taxi ramp via G', bG, alongB, 'T4')).destination).toEqual({ kind: 'ramp', terminal: 'T4', rampHandoff: 'rhG' });
    expect(pathOf(route('taxi ramp via R:G', bG, alongB, 'T4')).destination).toMatchObject({ rampHandoff: 'rhG' });
  });
});

describe('a ramp route that misses', () => {
  it("names the terminal's ramp entrances, so the player knows which do lead there (seed 666, JBU639: six tries for T5)", () => {
    // Off 31L northbound on MB at B/MB/P; right onto B is east, and G meets no T5 entrance.
    expect(route('taxi ramp via R:B G', 'n45349123', 'n5969626551', 'T5')).toEqual({
      type: 'unable',
      reason: "taxiway G doesn't lead to a ramp entrance for T5 in the direction of travel (T5's ramp entrances: A4, D, DA, F)",
    });
  });
});

describe('a turn after a fork that no branch allows (1.14 F5)', () => {
  it("answers unable, never throws: from T7's VA entrance, VA A U U2 (U's branches meet U2 only at sharp turns)", () => {
    for (const runway of ['31L', '31R']) {
      const result = route(`taxi ${runway} via VA A U U2`, 'n9328838863', 'x13b-g1011144695-j', 'T7');
      expect(result).toMatchObject({ type: 'unable' });
    }
  });
});

describe('a sharp turn after a fork (runway-configs 1.3)', () => {
  it("from T7's VA, where no branch of VA turns right onto A any gentler (90.3°): right onto A, not round the ring", () => {
    const path = pathOf(route('taxi 31L via VA A F Z', 'n9328838863', 'x13b-g1011144695-j', 'T7'));
    expect(path.lengthM).toBeLessThan(3500);
  });

  it('from D coming south-west, where D forks before A and no branch turns left gently (99°): left onto A, not 6.7 km round the ring', () => {
    const path = pathOf(route('taxi via D A hs DA', 'n46575776', 'n46582735', 'T4'));
    expect(path.lengthM).toBeLessThan(400);
  });

  it("from SA coming west, where one branch is built for each way along B: takes it, and doesn't ask about the other's sharp turn the same way (113°)", () => {
    const path = pathOf(route('taxi via SA B hs S', 'n4057425333', 'n4057425340', 'T8'));
    expect(path.lengthM).toBeLessThan(200);
  });
});

describe('links that carry a taxiway straight on past its OSM name (runway-configs 1.4)', () => {
  const names = (path: RoutePath) => path.edges.map((e) => KJFK.edges.get(e)?.name).filter((n, i, all) => n !== all[i - 1]);

  it('HB runs from A to B: "A HB B" crosses by it, and "B HB" reaches T4', () => {
    const across = pathOf(route('taxi ramp via A HB B F', 'n4057398094', 'n1743802427', 'T5'));
    expect(names(across)).toEqual(['HB', 'B', 'F']);
    const in4 = pathOf(route('taxi ramp via B HB', 'n4057398092', 'n5969626565', 'T4'));
    expect(names(in4)).toEqual(['HB']);
    expect(in4.destination).toEqual({ kind: 'ramp', terminal: 'T4', rampHandoff: 'rhHB' });
  });

  it('C6 runs from C toward W: "W C6 R:C" (Q, playtest A), where C6 forks 300 m before C and C north-west is straight ahead from the fork, but right at C', () => {
    const path = pathOf(route('taxi ramp via W C6 R:C V B KG', 'n46568959', 'n46568719', 'T4'));
    expect(path.destination).toEqual({ kind: 'ramp', terminal: 'T4', rampHandoff: 'rhKG' });
    expect(path.lengthM).toBeLessThan(5000);
  });
});

describe('a taxiway that splits on its way to the place it holds short of (runway-configs 1.5)', () => {
  it('"B U hs A": U splits before A, one branch for each way along it, so the stop is the split, and the next clearance picks the branch', () => {
    const split = 'n9328929569';
    const path = pathOf(route('taxi via B U hs A', 'n9328929601', 'n599052809', 'T7'));
    const { destination } = path;
    if (destination.kind !== 'limit') throw new Error(`ends at a ${destination.kind}`);
    expect(path.nodes[destination.stop.index]).toBe(split);
    expect(destination.stop.aheadM).toBe(0);
    const before = path.nodes[path.nodes.indexOf(split) - 1] ?? '';
    const left = pathOf(route('taxi ramp via U L:A A1', split, before, 'T7'));
    expect(left.lengthM).toBeLessThan(200);
    expect(sharpestDeg(before, left)).toBeLessThan(120);
  });

  it('"D hs B" over 13L/31R: the two crossings come together again before B, so it takes the shorter, and stops at the node before B, 38 m short, as usual', () => {
    const path = pathOf(route('taxi via D hs B', 'n46582783', 'xhD13L', 'T4'));
    expect(Math.round(path.lengthM)).toBe(169); // 239 m by the other crossing
    const { destination } = path;
    if (destination.kind !== 'limit') throw new Error(`ends at a ${destination.kind}`);
    expect(destination.stop).toEqual({ index: path.nodes.indexOf('n8025529400'), aheadM: 0, holdShort: null });
  });

  it('flown: a B77W told "B U hs A" stops with its nose on the split, then "U L:A A1" takes it to T7', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'TST1', type: 'B77W', role: 'arrival', terminal: 'T7', at: { kind: 'node', node: 'n9328929601', arrivedVia: edge('n9328929601', 'n599052809') } });
    const tell = (text: string) => {
      const parsed = parseTerse(`TST1 ${text}`);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
    };
    /** Steps until it arrives, at most two minutes; what it arrived at. */
    const arrival = () => {
      for (let t = 0; t < 1200; t++) {
        step(sim, 1);
        for (const e of drainEvents(sim)) if (e.type === 'arrived') return e.destination;
      }
      throw new Error('not there in two minutes');
    };
    tell('taxi via B U hs A');
    expect(arrival()).toMatchObject({ kind: 'limit', target: { name: 'A' } });
    const ac = sim.world.aircraft.find((x) => x.callsign === 'TST1');
    if (!ac) throw new Error('TST1 is gone');
    const place = placeOf(ac.track, ac.s);
    expect(place.kind).toBe('node');
    expect(ac.track.nodes[place.i]).toBe('n9328929569');
    tell('taxi ramp via U L:A A1');
    expect(arrival()).toEqual({ kind: 'ramp', terminal: 'T7', rampHandoff: 'rhA1' });
  });

  it('"penalty via Q2": Q2 splits for two different stands, so the pilot still asks', () => {
    expect(route('taxi penalty via Q2', 'n14158118187', 'n14158118180', 'T1')).toMatchObject({ type: 'ambiguous', taxiway: 'Q2' });
  });
});

describe('a second look, LOOK_AHEAD_FAR_M past the first junction (runway-configs 1.6)', () => {
  it('"B G hs A" coming down B: the fillet onto G goes only south-east, so it turns at B/G, 76 m on (refused before)', () => {
    const path = pathOf(route('taxi via B G hs A', 'n45298966', 'n4058789628', 'T4'));
    expect(path.nodes).toContain('n45377378');
    expect(path.lengthM).toBeLessThan(650);
  });

  it('"J B hs K" and "WW B hs V" turn the short way at the real junction, not 7 km round from the fillet before it', () => {
    expect(Math.round(pathOf(route('taxi via J B hs K', 'n8025526863', 'n4058549608', 'T4')).lengthM)).toBe(150); // 7,222 m before
    expect(Math.round(pathOf(route('taxi via WW B hs V', 'n9328929527', 'n13771028762', 'T7')).lengthM)).toBe(309); // 7,074 m before
  });
});

describe('a said turn looks past the first node of a multi-node junction (2.13)', () => {
  // ANA7953 at KJFK seed 5, stopped clear of 31R at D: on the edge from n46582784 to n46568719
  // (investigations/2.10-voice-play.md, "The refused turns, investigated").
  const [ana, from] = ['n46568719', 'n46582784'];
  const edgeAfter = (path: RoutePath, node: string) => {
    const i = path.nodes.indexOf(node);
    if (i < 0) throw new Error(`the path doesn't pass ${node}`);
    return KJFK.edges.get(path.edges[i] as string);
  };

  it("ANA7953 (Q's play): left onto B from U heading south-east turns at B/U, past the fillet that only goes right", () => {
    // n9328929610 starts a fillet curving right onto B (south-west); B/U, n45294124, is 32 m on.
    // B north-east leads to the terminals (T4 here), not to the 31s' departure lines.
    const path = pathOf(route('taxi ramp T4 via C1 U1 U L:B', ana, from, 'T4'));
    expect(edgeAfter(path, 'n45294124')?.name).toBe('B');
    expect(edgeAfter(path, 'n9328929610')?.name).toBe('U');
  });

  it("ANA7953 (Q's play): right onto VA from A heading south-east takes the second A/VA node, toward T7's VA entrance", () => {
    // VA crosses A at n1744034741 (VA only north-east: left) and n5326590474, 21 m on (VA south-west: right).
    const path = pathOf(route('taxi ramp via C1 U1 U L:A R:VA', ana, from, 'T7'));
    expect(edgeAfter(path, 'n5326590474')?.name).toBe('VA');
    expect(edgeAfter(path, 'n1744034741')?.name).toBe('A');
    expect(path.destination).toMatchObject({ kind: 'ramp', terminal: 'T7', rampHandoff: 'rhVA' });
  });

  it('a said side that no node gives within LOOK_AHEAD_M keeps the first junction\'s refusal', () => {
    // C ends at C/C1 and C1 carries on 9° left: straight on, not left (Q: stays so).
    expect(resolveRoute(KJFK, taxi('taxi ramp via C L:C1'), { node: 'n9328929663', arrivedVia: 'w5823300-n9328929663-n46558845', terminal: 'T7' })).toEqual({
      type: 'unable',
      reason: "taxiway C1 doesn't go left from C/C1",
    });
    // Along B from B/F, G goes left at the first node; right is 76 m on, past LOOK_AHEAD_M. The second
    // look (1.6) reaches it, but G doesn't lead to T7 that way either, so the first look's reason stands.
    expect(resolveRoute(KJFK, taxi('taxi ramp via B R:G'), { node: 'n4058789613', arrivedVia: 'w5786355-n45298966-n4058789613', terminal: 'T7' })).toEqual({
      type: 'unable',
      reason: "taxiway G doesn't go right from B north-east of G",
    });
  });

  it('with no turn said, the first junction decides, as before 2.13 (results taken from the code before it)', () => {
    expect(route('taxi ramp T4 via C1 U1 U B', ana, from, 'T4')).toMatchObject({ type: 'path', destination: { kind: 'ramp', terminal: 'T4', rampHandoff: 'rhKG' } });
    expect(pathOf(route('taxi ramp T4 via C1 U1 U B', ana, from, 'T4')).nodes).toHaveLength(52);
    // P.6 (Q, 2026-11-23): the clearly shorter way, not round A (70 nodes before P.6).
    expect(pathOf(route('taxi ramp via C1 U1 U A VA', ana, from, 'T7')).nodes).toHaveLength(31);
    expect(resolveRoute(KJFK, taxi('taxi ramp via B G'), { node: 'n4058789613', arrivedVia: 'w5786355-n45298966-n4058789613', terminal: 'T7' })).toEqual({
      type: 'unable',
      reason: "taxiway G doesn't lead to a ramp entrance for T7 in the direction of travel (T7's ramp entrances: A1, VA, VV, W)",
    });
  });

  it('every KJFK junction: a side a first node hides, offered within LOOK_AHEAD_M along the taxiway, is reachable when said', () => {
    // For each taxiway X, each way along it from each of its edges, and each taxiway Y it meets:
    // the sides offered at the first node where Y can be reached, then any other side offered at
    // a later node within LOOK_AHEAD_M along X. Each such side, said, must not be refused as
    // "doesn't go <side>" at the first node. 24 were before 2.13.
    const names = [...new Set([...KJFK.edges.values()].flatMap((e) => (e.kind === 'taxiway' && e.name !== undefined ? [e.name] : [])))];
    const sides = (node: string, arrived: string, y: string) => new Set(turnPicks(KJFK, node, arrived, y).map((p) => p.pick));
    const hidden: { x: string; y: string; side: string; start: string; via: string; first: string }[] = [];
    const seen = new Set<string>();
    for (const e of KJFK.edges.values()) {
      if (e.kind !== 'taxiway' || e.name === undefined) continue;
      const x = e.name;
      for (const start of [e.to, e.from]) {
        let [node, arrived, dist] = [start, e.id, 0];
        const first = new Map<string, { node: string; sides: Set<string>; dist: number }>();
        for (let hops = 0; hops < 40; hops++) {
          for (const y of names) {
            if (y === x) continue;
            const here = sides(node, arrived, y);
            if (here.size === 0) continue;
            const f = first.get(y);
            if (f === undefined) first.set(y, { node, sides: here, dist });
            else if (dist - f.dist <= LOOK_AHEAD_M) {
              for (const side of here) {
                const key = `${x}|${y}|${f.node}|${side}`;
                if (side === 'straight' || f.sides.has(side) || seen.has(key)) continue;
                seen.add(key);
                hidden.push({ x, y, side, start, via: e.id, first: f.node });
              }
            }
          }
          const on = edgesAt(KJFK, node).filter((n) => n.kind === 'taxiway' && n.name === x && n.id !== arrived);
          if (on.length !== 1) break;
          const nextEdge = on[0] as (typeof on)[number];
          dist += edgeLength(KJFK, nextEdge);
          node = otherEnd(nextEdge, node);
          arrived = nextEdge.id;
          if (dist > 2 * LOOK_AHEAD_M + 200) break;
        }
      }
    }
    expect(hidden.length).toBeGreaterThanOrEqual(20);
    const refused = hidden.flatMap((h) => {
      const turn = h.side === 'left' ? 'L' : 'R';
      const result = resolveRoute(KJFK, taxi(`taxi ramp via ${h.x} ${turn}:${h.y}`), { node: h.start, arrivedVia: h.via, terminal: 'T7' });
      const refusal = `taxiway ${h.y} doesn't go ${h.side} from ${junctionName(KJFK, h.first)}`;
      return result.type === 'unable' && result.reason === refusal ? [`along ${h.x}: ${refusal}`] : [];
    });
    expect(refused).toEqual([]);
  });
});

describe("a departure's first taxiway is the stub it leaves the ramp by (P.5)", () => {
  // Q: "often when the acft is first taxiing, i have to include its starting taxiway in its
  // instructions (even though it should really already know it's on that)". A departure becomes
  // the player's at a ramp handoff, its track ending on a ramp lane; the stub taxiway out of
  // the handoff is the taxiway it's on, whatever the lane is called (or if it's unnamed).
  //
  // The routes are the bot's (src/sim/test/routes.ts) from each departure-use handoff, along each
  // ramp lane into it, to each runway end that takes departures in the default configuration,
  // keeping KJFK's flows. The bot always names the stub first; the same route with the stub
  // dropped is what Q would say.
  const rules = flowRules(KJFK, KJFK_FLOWS, configuredExits(KJFK));
  const config = KJFK.airport.configurations.find((c) => c.id === KJFK.airport.defaultConfiguration);
  if (!config) throw new Error('KJFK has no default configuration');
  const ends = config.runways.filter((u) => u.roles.includes('departures')).map((u) => u.end);
  const handoffs = KJFK.airport.rampHandoffs.filter((h) => h.use !== 'arrivals');
  const stubOf = (node: string) => [...new Set(edgesAt(KJFK, node).flatMap((e) => (e.kind === 'taxiway' && e.name !== undefined ? [e.name] : [])))];
  const verdict = (r: RouteResult) => (r.type === 'path' ? `path ${r.edges.join(' ')}` : r.type === 'unable' ? `unable: ${r.reason}` : `ambiguous at ${r.node}`);
  const brief = (v: string) => (v.length > 140 ? `${v.slice(0, 60)}…${v.slice(-60)} (${v.split(' ').length - 1} edges)` : v);

  it('naming the stub or not gives the same path, or the same refusal, for every handoff, lane and runway end', () => {
    const mismatches: string[] = [];
    const crossingOnStub: string[] = [];
    let cases = 0;
    const twoNames: string[] = [];
    for (const handoff of handoffs) {
      const stubs = stubOf(handoff.node);
      // Two taxiway names at the node (NA: NA and N): no one stub, so today's rule stands there.
      if (stubs.length !== 1) {
        twoNames.push(`${handoff.name} (${stubs.join(', ')})`);
        continue;
      }
      for (const lane of edgesAt(KJFK, handoff.node).filter((e) => e.kind === 'rampLane')) {
        for (const end of ends) {
          const start = { node: handoff.node, arrivedVia: lane.id, terminal: handoff.terminals?.[0] ?? null };
          const found = findRoute(KJFK, start, { kind: 'runway', end }, rules);
          if (!found) throw new Error(`no bot route for ${handoff.name} (${lane.id}) to ${end}`);
          const [stub, ...rest] = found.items;
          if (stub?.taxiway !== stubs[0] || rest.length === 0) {
            throw new Error(`${handoff.name} (${lane.id}) to ${end}: the bot's route "${viaText(found.items)}" doesn't start with the stub ${stubs[0]} and go on`);
          }
          cases++;
          const withStub = resolveRoute(KJFK, taxi(`taxi ${end} via ${viaText(found.items)}`), start);
          const without = resolveRoute(KJFK, taxi(`taxi ${end} via ${viaText(rest)}`), start);
          if (verdict(withStub) === verdict(without)) continue;
          // Naming the stub also names a runway it crosses before the next item (G and F cross
          // 4L/22R); leadOut refuses a crossing the route doesn't name, for any aircraft on a
          // taxiway, so without the stub that route is refused. Not P.5's to change.
          const leaves = withStub.type === 'path' ? withStub.edges.findIndex((e) => KJFK.edges.get(e)?.name !== stubs[0]) : -1;
          const crossesOnStub = withStub.type === 'path' && withStub.nodes.slice(0, leaves + 1).some((n) => edgesAt(KJFK, n).some((e) => e.kind === 'runway'));
          if (crossesOnStub && without.type === 'unable') {
            crossingOnStub.push(`${handoff.name} (${lane.id}) to ${end}`);
          } else {
            mismatches.push(`${handoff.name} (${lane.id}) to ${end}: "via ${viaText(found.items)}" is ${brief(verdict(withStub))}; "via ${viaText(rest)}" is ${brief(verdict(without))}`);
          }
        }
      }
    }
    console.info(`stub sweep: ${cases} handoff x lane x runway end cases over ${ends.join(', ')}; two stub names: ${twoNames.join('; ')}`);
    expect(twoNames).toEqual(['NA (NA, N)']);
    expect(mismatches).toEqual([]);
    expect(crossingOnStub).toEqual([
      'G (w1354939244-n45377108-n5969626311) to 31L',
      'F (w158042013-n5969626406-n9322616755) to 31R',
      'F (w632238130-n9322616755-n5969626406) to 31R',
      'F (w632238131-n5969626406-n9322669678) to 31R',
    ]);
  });

  it("a refusal from F names the stub F, never the ramp lane OUTER, HEAVY or INNER", () => {
    const f = KJFK.airport.rampHandoffs.find((h) => h.name === 'F');
    if (!f) throw new Error('no entrance F');
    const lanes = edgesAt(KJFK, f.node).filter((e) => e.kind === 'rampLane');
    expect(new Set(lanes.map((l) => l.name))).toEqual(new Set(['OUTER', 'HEAVY', 'INNER']));
    for (const lane of lanes) {
      const result = resolveRoute(KJFK, taxi('taxi 31R via L:FA L:Y R:YA'), { node: f.node, arrivedVia: lane.id, terminal: f.terminals?.[0] ?? null });
      expect(result).toEqual({ type: 'unable', reason: "reaching FA means crossing runway 4L/22R on F, which the route doesn't name" });
      expect(JSON.stringify(result)).not.toMatch(/OUTER|HEAVY|INNER/);
    }
  });
});

// P.6 (Q, 2026-11-23): the junctions of investigations/playtest-junctions.md.
describe('P.6: a "don\'t meet" refusal says which short taxiway joins them', () => {
  // On B heading toward B/F, 57 m before the fillet to F.
  const onB = (text: string) => route(text, 'n5326590639', 'n45298964', 'T7');

  it("B and Z: F joins them, and what to say", () => {
    expect(onB('taxi 31L via B Z')).toEqual({ type: 'unable', reason: "taxiways B and Z don't meet: F joins them (via B F Z)" });
  });

  it('V and U: B joins them (an A320 on V at B/V)', () => {
    expect(route('taxi ramp via V U A VV', 'n1744034740', 'n9328929559', 'T7')).toEqual({ type: 'unable', reason: "taxiways V and U don't meet: B joins them (via V B U)" });
  });

  it('U and VA: A joins them', () => {
    expect(route('taxi ramp via B U VA', 'n1744034740', 'n9328929559', 'T7')).toEqual({ type: 'unable', reason: "taxiways U and VA don't meet: A joins them (via U A VA)" });
  });

  it('no short taxiway joins them: the plain refusal', () => {
    // MD (31L's exit) and F: nothing named meets both within 300 m.
    expect(route('taxi ramp via F', 'n1744054649', 'n5969626549', 'T5')).toEqual({ type: 'unable', reason: "taxiways MD and F don't meet" });
  });
});

describe('P.6 (P.5 follow-up): NA, where two taxiway names meet at the entrance', () => {
  // The unnamed ramp lane into NA (7 m) leads into the stub N; before, "via L:B …" was "taxiway B
  // can't be reached from N/NA" because two names met there and neither was taken as the stub.
  it('from the unnamed lane, a route that leaves the stub unsaid is the route that names it', () => {
    const na = KJFK.airport.rampHandoffs.find((h) => h.name === 'NA');
    const lane = na && edgesAt(KJFK, na.node).find((e) => e.kind === 'rampLane' && e.name === undefined);
    if (!na || !lane) throw new Error('NA has no unnamed lane');
    const start = { node: na.node, arrivedVia: lane.id, terminal: 'T1' as const };
    const withStub = resolveRoute(KJFK, taxi('taxi 31L via N L:B R:J R:Z'), start);
    const without = resolveRoute(KJFK, taxi('taxi 31L via L:B R:J R:Z'), start);
    expect(withStub.type).toBe('path');
    expect(without).toEqual(withStub);
  });
});

/** The taxiway names a path runs along, repeats collapsed, and its length in metres. */
function runs(path: RoutePath): string {
  const names: string[] = [];
  for (const id of path.edges) {
    const name = KJFK.edges.get(id)?.name ?? '.';
    if (names.at(-1) !== name) names.push(name);
  }
  return `${names.join(' ')} ${Math.round(path.lengthM)} m`;
}

describe('P.6: a first item looks on, as the later ones do (2.13)', () => {
  // On A heading toward A/F, 461 m before the fillet node (n4058789627, 31 m before A/F) that joins
  // F east of A/F. "L:F" is F west, to T5, at A/F itself.
  const north = (text: string, node = 'n1743805030', from = 'n4058549682') => route(text, node, from, 'T5');

  it('case 9: "L:F" as the first item, from A heading north, reaches T5 by A/F', () => {
    expect(runs(pathOf(north('taxi ramp via L:F')))).toBe('A F 552 m');
  });

  it("case 9: the same from the fillet node itself", () => {
    expect(runs(pathOf(north('taxi ramp via L:F', 'n4058789627', 'n1743805030')))).toBe('A F 91 m');
  });

  it('case 10: "R:A A4" from F heading west, 45 m east of A/F: A north at A/F, not the fillet south', () => {
    const result = route('taxi ramp via R:A A4', 'n9328972991', 'n45298966', 'T5');
    expect(runs(pathOf(result))).toBe('F A A4 1037 m');
  });

  it('case 8, no turn said: "F" and "A F" from A heading north go to A/F, not the fillet east that dead-ends', () => {
    expect(runs(pathOf(north('taxi ramp via F')))).toBe('A F 552 m');
    expect(runs(pathOf(north('taxi ramp via A F')))).toBe('A F 552 m');
    expect(runs(pathOf(north('taxi ramp via A F', 'n4058789627', 'n1743805030')))).toBe('A F 91 m');
  });
});

describe('P.6: where two ways complete the route, the shorter is taken if it is at least 3x shorter', () => {
  // An A320 at exit V, on V at B/V, for T7: U forks onto A at n9328929569, and both ways along A
  // reach each T7 entrance.
  const atV = (text: string) => route(text, 'n1744034740', 'n9328929559', 'T7');

  it('case 5: "B U A VV" takes VV 157 m on, not the one 6.5 km round the ring', () => {
    expect(runs(pathOf(atV('taxi ramp via B U A VV')))).toBe('B . U A VV 380 m');
  });

  it('case 6: "B U A VA" takes VA 254 m on, not the 6.4 km way that was the only one that completed', () => {
    expect(runs(pathOf(atV('taxi ramp via B U A VA')))).toBe('B . U A VA 479 m');
  });

  it('case 12: "A F Z" from T5 DA goes the short way down A', () => {
    const da = KJFK.airport.rampHandoffs.find((h) => h.name === 'DA');
    const lane = da && edgesAt(KJFK, da.node).find((e) => e.kind === 'rampLane');
    if (!da || !lane) throw new Error('no entrance DA');
    const path = pathOf(resolveRoute(KJFK, taxi('taxi 31L via A F Z'), { node: da.node, arrivedVia: lane.id, terminal: 'T5' }));
    expect(runs(path)).toBe('DA A F Z 2480 m');
  });

  it('case 11: "A A4" from F heading west takes A north at A/F (934 m to A4), not the fillet onto A south and 5.8 km round', () => {
    expect(runs(pathOf(route('taxi ramp via A A4', 'n9328972991', 'n45298966', 'T5')))).toBe('F A A4 1037 m');
    expect(runs(pathOf(route('taxi ramp via F A A4', 'n9328972991', 'n45298966', 'T5')))).toBe('F A A4 1037 m');
  });

  it('a genuinely close two-way case stays ambiguous: B round the ring from B/F, either way', () => {
    // Both ways along B from F reach a T4 entrance; neither is 3x the other.
    expect(route('taxi ramp via B', 'n45298966', 'n9328972991', 'T4')).toMatchObject({ type: 'ambiguous', node: 'n45298966', taxiway: 'B' });
  });
});

describe('P.6 (P.5 follow-up): where the stub itself crosses a runway, the refusal says so', () => {
  it("G to 31L without naming G: the crossing of 4L/22R on G, not \"G doesn't reach Z\"", () => {
    const g = KJFK.airport.rampHandoffs.find((h) => h.name === 'G');
    const lane = g && edgesAt(KJFK, g.node).find((e) => e.kind === 'rampLane');
    if (!g || !lane) throw new Error('no entrance G');
    const result = resolveRoute(KJFK, taxi('taxi 31L via R:Z'), { node: g.node, arrivedVia: lane.id, terminal: 'T4' });
    expect(result).toEqual({ type: 'unable', reason: "reaching Z means crossing runway 4L/22R on G, which the route doesn't name" });
  });
});

describe('lines that share a junction: one on the last taxiway named comes first (runway-configs 2.3; Q, 2026-12-17)', () => {
  // 22R's lines (3.1). E's queue runs along E through C's and FB's junctions, where their own lines
  // start. The data lists E's first; listed last, the same taxiways still reach the same lines.
  const ids = ['line22R', 'line22R-EE', 'line22R-FB', 'line22R-C'];
  const own = kjfkOverrides.departureLines.add.filter((l) => ids.includes(l.id));
  const others = kjfkOverrides.departureLines.add.filter((l) => !ids.includes(l.id));
  for (const [order, lines] of [["E's line first in the file", own], ["E's line last", [...own].reverse()]] as const) {
    it(`from T5's DA along DB, each taxiway named last is the line it ends on, ${order} (22L-22R)`, () => {
      const index = indexAirport(withConfiguration(loadAirport(kjfkAirport, { ...kjfkOverrides, departureLines: { add: [...others, ...lines] } }), '22L-22R'));
      const lane = edgesAt(index, 'n45368785').find((e) => e.kind === 'rampLane');
      if (!lane) throw new Error('DA has no ramp lane');
      const lineOf = (via: string) => {
        const { destination } = pathOf(resolveRoute(index, taxi(`taxi 22R via DA R:A L:DB ${via}`), { node: 'n45368785', arrivedVia: lane.id, terminal: 'T5' }));
        return destination.kind === 'runway' ? destination.departureLine : destination.kind;
      };
      expect(['R:C', 'R:FB', 'R:C L:E', 'R:FB L:E', 'R:C L:E R:EE'].map(lineOf)).toEqual(['line22R-C', 'line22R-FB', 'line22R', 'line22R', 'line22R-EE']);
    });
  }
});

describe("a hold short at a departure line's front is a taxi to its runway only where that runway departs (runway-configs 3.1)", () => {
  // On C toward 4L/22R. C's hold is the front of 22R's line on C: in the 31s, a place to stop
  // before crossing; in 22L-22R, a taxi to 22R.
  const onC = (configuration: string) => {
    const index = indexAirport(withConfiguration(loadAirport(kjfkAirport, kjfkOverrides), configuration));
    const arrived = edgesAt(index, 'n45295088').find((e) => e.name === 'C' && !e.id.includes('n9328929658'));
    if (!arrived) throw new Error('no C into n45295088');
    return pathOf(resolveRoute(index, taxi('taxi via C hs 22R'), { node: 'n45295088', arrivedVia: arrived.id, terminal: null }));
  };

  it('in the 31s, `taxi via C hs 22R` stops at C\'s hold as a hold short; in 22L-22R, the same stop is a taxi to 22R', () => {
    const [in31s, in22] = [onC('31s'), onC('22L-22R')];
    expect(in31s.destination).toMatchObject({ kind: 'limit', target: { kind: 'runway', name: '22R' }, stop: { holdShort: 'h8025526874' } });
    expect(in22.destination).toEqual({ kind: 'runway', runwayEnd: '22R', departureLine: 'line22R-C', holdShort: 'h8025526874' });
    expect(in22.edges).toEqual(in31s.edges);
  });
});

describe('31L by configuration (runway-configs 3.2)', () => {
  it('`taxi 31L via KG L:A J` from T4 ends at K\'s line, past the 4L crossing, in the 22s; in the 31s it ends where it does today, at JB', () => {
    const airport = loadAirport(kjfkAirport, kjfkOverrides);
    const lane = 'w5787183-n6965035961-n9316949013';
    const lineOf = (configuration: string) => {
      const index = indexAirport(withConfiguration(airport, configuration));
      const { destination } = pathOf(resolveRoute(index, taxi('taxi 31L via KG L:A J'), { node: 'n9316949013', arrivedVia: lane, terminal: 'T4' }));
      return destination.kind === 'runway' ? destination.departureLine : destination.kind;
    };
    expect([lineOf('22s'), lineOf('31s'), lineOf('4s')]).toEqual(['line31L-K', 'line31L-JB', 'line31L-JB']);
  });
});

describe('staging 31L on JA and JB (3B.10; Q, playtest B: "i feel like i should be able to use JA/JB as holding spots")', () => {
  /** East on J, west of JB and JA. */
  const ON_J = { node: 'n8025529441', arrivedVia: 'w5786911-n2994352441-n8025529441', terminal: null };
  const lineOf = (text: string) => {
    const parsed = parseTerse(`D1 ${text}`);
    if (!parsed.ok || parsed.command.type !== 'transmission') throw new Error(text);
    const taxi = parsed.command.instructions[0] as Taxi;
    const result = resolveRoute(KJFK, taxi, ON_J);
    return result.type === 'path' && result.destination.kind === 'runway' ? result.destination.departureLine : result.type;
  };

  it('JA and JB are 31L departure lines, each to its own hold line; via J Z is still Z; plain via J stops at JB, the first J reaches', () => {
    expect([lineOf('taxi 31L via J JA'), lineOf('taxi 31L via J JB'), lineOf('taxi 31L via J Z'), lineOf('taxi 31L via J')]).toEqual(['line31L-JA', 'line31L-JB', 'line31L', 'line31L-JB']);
  });
});

describe('31L from the Zulu pad (3A.24; Q, the 4s: "i can route an aircraft onto it, but it can\'t loop back to takeoff")', () => {
  /** On the pad's spot, come in along its lane. */
  const ON_PAD = { node: 'x14-zT', arrivedVia: 'x14-z-x14-zT1-x14-zT', terminal: null };
  /** On Z southbound at J, short of 31L's J-side hold. */
  const ON_Z = { node: 'n4068921630', arrivedVia: 'w162541291-n4068921630-n10709945044', terminal: null };
  const base = loadAirport(kjfkAirport, kjfkOverrides);

  it.each(['31s', '4s'])('in the %s, `taxi 31L via Z` from the pad is its own line on the pad\'s side; from J it is still the J side\'s', (config) => {
    const index = indexAirport(withConfiguration(base, config));
    const line = (start: typeof ON_PAD) => {
      const r = resolveRoute(index, taxi('taxi 31L via Z'), start);
      return r.type === 'path' && r.destination.kind === 'runway' ? [r.destination.departureLine, r.destination.holdShort] : [r.type, 'reason' in r ? r.reason : ''];
    };
    expect(line(ON_PAD)).toEqual(['line31L-Z', 'h8025529447']);
    expect(line(ON_Z)).toEqual(['line31L', 'h8025529445']);
  });
});
