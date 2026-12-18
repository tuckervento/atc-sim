// KJFK (PLAN 1.5): the imported base plus the hand-curated overrides, with Q's answers applied
// (docs/airports/KJFK-questions.md; what was set and where is in docs/airports/KJFK-notes.md).

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import type { Taxi } from '../sim/commands.ts';
import { resolveRoute, type RoutePath, type RouteResult } from '../sim/route.ts';
import { parseTerse } from '../sim/terse.ts';
import { findRoute, goalText } from '../sim/test/routes.ts';
import { edgeLength, edgePolyline, edgesAt, indexAirport, otherEnd, withConfiguration } from './graph.ts';
import { loadAirport } from './load.ts';
import type { Point } from './types.ts';
import { validateAirport } from './validate.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);
const INDEX = indexAirport(KJFK);

function pathOf(result: RouteResult): RoutePath {
  if (result.type !== 'path') throw new Error(`expected a path, got ${JSON.stringify(result)}`);
  return result;
}

/** The path is connected: each edge joins its two nodes, and none is closed or a runway edge. */
function expectConnected(path: RoutePath): void {
  expect(path.nodes.length).toBe(path.edges.length + 1);
  path.edges.forEach((id, i) => {
    const edge = INDEX.edges.get(id);
    expect(edge?.closed, id).toBeUndefined();
    expect(edge?.kind, id).not.toBe('runway');
    expect([edge?.from, edge?.to].sort(), id).toEqual([path.nodes[i], path.nodes[i + 1]].sort());
  });
}

/** The taxiway names along a path, consecutive repeats merged; unnamed edges show as "(lead-in)" or "(connector)" by position. */
function namesAlong(edges: string[]): string[] {
  const names = edges.map((id) => INDEX.edges.get(id)?.name ?? '(unnamed)');
  const merged = names.filter((n, i) => n !== names[i - 1]);
  return merged.map((n, i) => (n === '(unnamed)' ? (i === merged.length - 1 ? '(lead-in)' : '(connector)') : n));
}

describe('KJFK', () => {
  it('loads from the base file plus overrides', () => {
    expect(KJFK.id).toBe('KJFK');
    expect(KJFK.source?.license).toContain('ODbL');
    expect(KJFK.terminals.map((t) => t.id)).toEqual(['T1', 'T4', 'T5', 'T7', 'T8']);
    expect(KJFK.defaultConfiguration).toBe('31s');
    // The Z and VA closures were temporary (Q1, Q11), so nothing is closed.
    expect(KJFK.edges.filter((e) => e.closed).length).toBe(0);
    // Q7's check-in points, the twins merged (Q, 1.13c: VA, W and S/SA were two nodes a few metres
    // apart each; one node each now, S keeping SA's lane); Q16's remote stands as T4 gates.
    expect(KJFK.rampHandoffs.map((h) => h.name)).toEqual(['NA', 'MA', 'M', 'KG', 'KF', 'HB', 'A10', 'G', 'DA', 'A4', 'D', 'F', 'VV', 'VA', 'A1', 'W', 'TA', 'NB', 'NC', 'S', 'T']);
    expect(KJFK.gates.length).toBe(161 + 23);
    expect(KJFK.gates.filter((g) => /^(7[2-9]|H\d)/.test(g.name)).every((g) => g.terminal === 'T4')).toBe(true);
    expect(KJFK.hangars.map((h) => [h.id, h.airlines])).toEqual([
      ['hgDAL', ['DAL']], ['hgAAL', ['AAL']], ['hgJBU', ['JBU']], ['hgKAL', ['KAL']], ['hgSIA', ['SIA']],
      ['hgANA', ['ANA']], ['hgFDX', ['FDX']], ['hgUAL', ['UAL']], ['hgDHL', []],
    ]);
  });

  it('validates with no errors or warnings (the approach holds beyond 31R, which guard no pavement, warned until 3A.14 gave them their own kind)', () => {
    const result = validateAirport(KJFK);
    expect(result.errors.map((e) => `${e.code}: ${e.message}`)).toEqual([]);
    expect(result.warnings.map((w) => [w.code, w.ids[0]])).toEqual([]);
  });

  it("binds the approach holds beyond 31R only where 31R lands (3A.14, Q): runway holds in the 31s, approach holds that bind nothing in the 4s", () => {
    const ids = ['h5607488397', 'h5607488398', 'h5607488399'];
    const kinds = (configuration: string) => ids.map((id) => indexAirport(withConfiguration(KJFK, configuration)).airport.holdShorts.find((h) => h.id === id)?.kind);
    expect(kinds('31s')).toEqual(['runway', 'runway', 'runway']);
    expect(kinds('4s')).toEqual(['approach', 'approach', 'approach']);
  });

  it("binds the approach holds beyond 31R where 31R lands, not where 13L does (runway-configs 3.3): runway holds in the 31s, approach holds that bind nothing in the 13s", () => {
    const ids = ['h5607488397', 'h5607488398', 'h5607488399'];
    expect(KJFK.holdShorts.filter((h) => ids.includes(h.id)).map((h) => h.approachEnd)).toEqual(['31R', '31R', '31R']);
    const kinds = (configuration: string) => ids.map((id) => indexAirport(withConfiguration(KJFK, configuration)).airport.holdShorts.find((h) => h.id === id)?.kind);
    expect(kinds('31s')).toEqual(['runway', 'runway', 'runway']);
    expect(kinds('13s')).toEqual(['approach', 'approach', 'approach']);
  });

  it('has the 13s (runway-configs 3.3, Q at 2.1): land 13L by D twice, DB, ZA, E, then the unnamed exit past 4L/22R; depart 13R from P full length, PE, PD and PC; peak 32 and 25', () => {
    const c = KJFK.configurations.find((x) => x.id === '13s');
    expect(c?.name).toBe('Land 13L, depart 13R');
    const exits = ['x13L-D1', 'x13L-D2', 'x13L-DB', 'x13L-ZA', 'x13L-E', 'x13L-U2565'];
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalPriority, u.exitOrder, u.departureLines])).toEqual([
      ['13L', ['arrivals'], undefined, exits, undefined],
      ['13R', ['departures'], undefined, undefined, undefined],
    ]);
    expect(KJFK.runwayExits.filter((x) => x.runwayEnd === '13L').map((x) => x.taxiway ?? null)).toEqual(['D', 'D', 'DB', 'ZA', 'E', null]);
    // Q's ILS figure (3.3): sized in the sim, two-hour soaks clean on seeds 1-3, departures waiting at the gate.
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '13L': 32 }, departuresPerHour: 25 });
    const lines = indexAirport(withConfiguration(KJFK, '13s')).airport.departureLines.filter((l) => l.runwayEnd === '13R');
    expect(lines.map((l) => [l.id, l.holdShort, l.exits.map((x) => x.taxiway)])).toEqual([
      ['line13R', 'h5969626546', ['PD', 'PE', 'PF']],
      ['line13R-PE', 'h5969626545', ['P']],
      ['line13R-PD', 'h5969626544', ['P']],
      ['line13R-PC', 'h5969626547', ['P']],
    ]);
  });

  it("has 13L-22L (runway-configs 3.4, Q at 2.1): land 13L by the 13s' exits and 22L by 22L-22R's; depart 13R from all four of its lines; peak sized within metering", () => {
    const c = KJFK.configurations.find((x) => x.id === '13L-22L');
    expect(c?.name).toBe('Land 13L and 22L, depart 13R');
    const exits13L = ['x13L-D1', 'x13L-D2', 'x13L-DB', 'x13L-ZA', 'x13L-E', 'x13L-U2565'];
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalPriority, u.arrivalExits, u.exitOrder, u.departureLines])).toEqual([
      ['13L', ['arrivals'], undefined, exits13L, exits13L, undefined],
      ['22L', ['arrivals'], undefined, ['x22L-H', 'x22L-J', 'x22L-Z'], ['x22L-H', 'x22L-J', 'x22L-Z'], undefined],
      ['13R', ['departures'], undefined, undefined, undefined, undefined],
    ]);
    // Q's figure is about 60 arrivals; one departing end's metering holds it near 32 (KJFK-notes.md, "13L-22L in the data").
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '13L': 20, '22L': 12 }, departuresPerHour: 25 });
    const lines = indexAirport(withConfiguration(KJFK, '13L-22L')).airport.departureLines.filter((l) => l.runwayEnd === '13R');
    expect(lines.map((l) => l.id)).toEqual(['line13R', 'line13R-PE', 'line13R-PD', 'line13R-PC']);
  });

  it("has 4s-4L (runway-configs 3.5, Q at 2.1): land 4R by the 4s' exits and 4L by its eight, in 2.1's order; 4L also departs from both its lines; peak sized within metering", () => {
    expect(KJFK.runwayExits.filter((x) => x.runwayEnd === '4L').map((x) => [x.id, x.taxiway ?? null, x.node, x.edge])).toEqual([
      ['x4L-U1298', null, 'n4058549598', 'w403505037-n4058549598-n4058549608'],
      ['x4L-U1714', null, 'n4057398100', 'w403393355-n4057398100-n4057398098'],
      ['x4L-GG', 'GG', 'n4057398119', 'w1356065549-n4057398119-n5326590578'],
      ['x4L-U2125', null, 'n4058789608', 'w403530909-n4058789602-n4058789608'],
      ['x4L-J', 'J', 'n2994352441', 'w5786911-n4058549608-n2994352441'],
      ['x4L-U2637', null, 'n12794286562', 'w403530911-hl1354727179.2-n12794286562'],
      ['x4L-G', 'G', 'n45356051', 'w1356065550-n45356051-n5326590543'],
      ['x4L-H', 'H', 'n45361441', 'w5786464-n4057398098-n45361441'],
    ]);
    const c = KJFK.configurations.find((x) => x.id === '4s-4L');
    expect(c?.name).toBe('Land 4R and 4L, depart 4L');
    const exits4L = ['x4L-U1298', 'x4L-U1714', 'x4L-GG', 'x4L-U2125', 'x4L-J', 'x4L-U2637', 'x4L-G', 'x4L-H'];
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalPriority, u.arrivalExits, u.exitOrder, u.departureLines])).toEqual([
      ['4R', ['arrivals'], undefined, ['x4R-F', 'x4R-FA', 'x4R-E'], ['x4R-F', 'x4R-FA', 'x4R-E'], undefined],
      ['4L', ['arrivals', 'departures'], undefined, exits4L, exits4L, undefined],
    ]);
    // 4L shares its time between landings and takeoffs: at 32 and 25 departures backed up, and every way of sizing
    // zapped a stuck plane on one seed; 28 and 22 is clean (KJFK-notes.md, "4s-4L in the data").
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '4R': 18, '4L': 10 }, departuresPerHour: 22 });
    const lines = indexAirport(withConfiguration(KJFK, '4s-4L')).airport.departureLines.filter((l) => l.runwayEnd === '4L');
    expect(lines.map((l) => l.id)).toEqual(['line4L', 'line4L-K2']);
  });

  it("has 4s-31L (runway-configs 3.6, Q): 4s-4L's runways, and 31L departing from K4 (crossing 31L at K, stacking on K4, lining up from KE's south side), KD and KE, K4's first for the bot", () => {
    const k4 = KJFK.departureLines.find((l) => l.id === 'line31L-K4');
    expect([k4?.runwayEnd, k4?.holdShort, k4?.edges, k4?.exits]).toEqual([
      '31L',
      'h5969626555',
      ['w551324788-n4057398142-n5969626556', 'w551324788-n5969626556-n4057398141', 'w5786872-n4057398141-n5969626555'],
      [{ taxiway: 'K', node: 'n4057398142', edge: 'w162510739-n4057398142-n4059009286' }],
    ]);
    const c = KJFK.configurations.find((x) => x.id === '4s-31L');
    expect(c?.name).toBe('Land 4R and 4L, depart 4L and 31L');
    const exits4L = ['x4L-U1298', 'x4L-U1714', 'x4L-GG', 'x4L-U2125', 'x4L-J', 'x4L-U2637', 'x4L-G', 'x4L-H'];
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalPriority, u.arrivalExits, u.exitOrder, u.departureLines])).toEqual([
      ['4R', ['arrivals'], undefined, ['x4R-F', 'x4R-FA', 'x4R-E'], ['x4R-F', 'x4R-FA', 'x4R-E'], undefined],
      ['4L', ['arrivals', 'departures'], undefined, exits4L, exits4L, undefined],
      ['31L', ['departures'], undefined, undefined, undefined, ['line31L-K4', 'line31L-KD', 'line31L-KE']],
    ]);
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '4R': 24, '4L': 12 }, departuresPerHour: 30 });
    // The bot aims at an end's first line (routes.ts goalOf): K4's, which comes first in the data.
    const lines = indexAirport(withConfiguration(KJFK, '4s-31L')).airport.departureLines;
    expect(lines.filter((l) => l.runwayEnd === '31L').map((l) => l.id)).toEqual(['line31L-K4', 'line31L-KD', 'line31L-KE']);
    expect(lines.filter((l) => l.runwayEnd === '4L').map((l) => l.id)).toEqual(['line4L', 'line4L-K2']);
  });

  it('has runways 4L/22R, 4R/22L, 13L/31R and 13R/31L, each a valid centerline with its tower position', () => {
    expect(KJFK.runways.map((r) => [r.id, r.ends[0].designator, r.ends[1].designator, r.towerPosition])).toEqual([
      ['4L/22R', '4L', '22R', 'twr-123.9'],
      ['4R/22L', '4R', '22L', 'twr-119.1'],
      ['13L/31R', '13L', '31R', 'twr-119.1'],
      ['13R/31L', '13R', '31L', 'twr-123.9'],
    ]);
    const index = indexAirport(KJFK);
    // Centerline length against the Chart Supplement (feet), within 1%.
    const chartFeet: Record<string, number> = { '4L/22R': 12079, '4R/22L': 8400, '13L/31R': 10000, '13R/31L': 14511 };
    for (const r of KJFK.runways) {
      const lengthM = KJFK.edges.filter((e) => e.runway === r.id).reduce((m, e) => m + edgeLength(index, e), 0);
      expect(Math.abs(lengthM / 0.3048 / (chartFeet[r.id] as number) - 1), r.id).toBeLessThan(0.01);
    }
    const codes = validateAirport(KJFK).errors.map((e) => e.code);
    expect(codes.filter((c) => c.startsWith('runway-') || c === 'duplicate-runway-end')).toEqual([]);
  });

  it('has runway hold-shorts protecting each runway on the taxiways that meet it, facing it', () => {
    const index = indexAirport(KJFK);
    // Taxiways that meet each runway on the FAA diagram (AL-610, cycle 2611), spot-checked
    // against the imported holds on the map sheet.
    const expected: Record<string, string[]> = {
      '4L/22R': ['J', 'K1', 'K2', 'K3', 'K4', 'H', 'G', 'F', 'EE', 'FB', 'C', 'YA'],
      '4R/22L': ['E', 'F', 'Z', 'FA'],
      '13L/31R': ['Y', 'YA', 'C1', 'C5', 'DB', 'D', 'E', 'U', 'U2', 'V', 'W', 'WW', 'ZA', 'FB'],
      '13R/31L': ['KE', 'KD', 'K', 'L', 'M', 'MB', 'MC', 'MD', 'PA', 'PC', 'PD', 'PE', 'PF', 'JA', 'JB', 'Y', 'Z'],
    };
    // The index's holds, resolved for the 31s: FB's holds for 13L/31R are approach holds, which
    // bind there because 31R lands (3A.14).
    const runwayHoldsOn = (runway: string, taxiway: string) =>
      index.airport.holdShorts.filter(
        (h) => h.kind === 'runway' && h.runways.includes(runway) && edgesAt(index, h.node).some((e) => e.kind === 'taxiway' && e.name === taxiway),
      );
    for (const [runway, taxiways] of Object.entries(expected)) {
      for (const taxiway of taxiways) expect(runwayHoldsOn(runway, taxiway).length, `${runway} on ${taxiway}`).toBeGreaterThan(0);
    }

    // Every runway hold faces its runway (its towardEdge leads closer to the centerline) and
    // stands 60–160 m from it (JFK's hold lines are about 85 m out; shallow exits more). Except:
    // - the three approach holds on FA/FB beyond 31R (Q15c), which face 13L/31R's extended
    //   centerline, not its pavement (checked below);
    // - Q12's FA hold onto 4R/22L, at the FA/FB merge 39.5 m out: FA runs into 22L alongside
    //   the runway, so no point on its last edge is farther out (docs/airports/KJFK-notes.md).
    const centerline = (runway: string) => KJFK.edges.filter((e) => e.runway === runway).map((e) => edgePolyline(index, e));
    const distanceTo = (runway: string, p: Point) => Math.min(...centerline(runway).map((line) => distanceToLine(p, line)));
    // Resolved for the 31s (the index): the approach holds bind as runway holds there (3A.14).
    const runwayHolds = index.airport.holdShorts.filter((h) => h.kind === 'runway');
    // 77 from stage a, plus Q15c's three approach holds (one, "31R-APCH", was removed in stage a)
    // and Q12's two added holds, on D north of 13L/31R and on FA onto 4R/22L.
    expect(runwayHolds.length).toBe(82);
    const approach = ['h5607488397', 'h5607488398', 'h5607488399'];
    const atMerge = 'hxFA4R';
    for (const id of approach) {
      const h = runwayHolds.find((x) => x.id === id);
      expect(h?.runways, id).toEqual(['13L/31R']);
      // It faces FB's crossing of 31R's extended centerline: the edge toward the FA/FB merge, or
      // for the one north of the crossing, toward the next hold down FB.
      expect(h?.towardEdge, id).toBe(
        { h5607488397: 'w5786535-n5607488398-n5607488397', h5607488398: 'w5786535-n45358355-n5607488398', h5607488399: 'w5786512-n5607488399-n45358355' }[id],
      );
    }
    const merge = runwayHolds.find((h) => h.id === atMerge);
    expect(merge && [merge.node, merge.towardEdge, merge.runways]).toEqual(['n45358355', 'w5786512-n45358355-n45357837', ['4R/22L']]);
    expect(distanceTo('4R/22L', [index.nodes.get('n45358355')?.x ?? 0, index.nodes.get('n45358355')?.y ?? 0])).toBeCloseTo(39.5, 0);
    for (const h of runwayHolds.filter((x) => !approach.includes(x.id) && x.id !== atMerge)) {
      const node = index.nodes.get(h.node);
      const toward = index.edges.get(h.towardEdge);
      expect(node && toward, h.id).toBeTruthy();
      if (!node || !toward) continue;
      const line = edgePolyline(index, toward);
      const next = (toward.from === h.node ? line[1] : line.at(-2)) as Point;
      for (const runway of h.runways) {
        const here = distanceTo(runway, [node.x, node.y]);
        expect(here, `${h.id} from ${runway}`).toBeGreaterThan(60);
        expect(here, `${h.id} from ${runway}`).toBeLessThan(160);
        expect(distanceTo(runway, next), `${h.id} faces ${runway}`).toBeLessThan(here);
      }
    }
    expect(validateAirport(KJFK).errors.filter((e) => e.code.startsWith('hold-short-'))).toEqual([]);
  });

  it("has the 31L departure line: Z from H to the front hold h8025529445, back along Z and Y for a long queue, with exits H then J (Q1, Q2)", () => {
    // The 31s' (the file also has K's, KD's and KE's, the 22s' alone: runway-configs 3.2).
    const lines = INDEX.airport.departureLines.filter((l) => l.runwayEnd === '31L');
    // And JA and JB, one aircraft each, to stage on (3B.10); and Z on the Zulu pad's side, one aircraft (3A.24).
    expect(lines.map((l) => [l.id, l.holdShort])).toEqual([['line31L', 'h8025529445'], ['line31L-JA', 'h8025529443'], ['line31L-JB', 'h8025529444'], ['line31L-Z', 'h8025529447']]);
    const line = lines[0];
    if (!line) throw new Error('no 31L line');
    // Back to front: Y from n45357551 to n45355700, then Z all the way (Q1's longer queue, then
    // Q1's line from n4057398125).
    expect(line.edges.map((id) => INDEX.edges.get(id)?.name)).toEqual(['Y', 'Z', 'Z', 'Z', 'Z', 'Z']);
    expect(line.edges[0]).toBe('w586977161-n45355700-n45357551');
    expect(line.edges.slice(3).every((id) => id.startsWith('w162541291') || id.startsWith('w5938318'))).toBe(true);
    expect(line.exits.length).toBeGreaterThanOrEqual(2);
    expect(line.exits.map((x) => [x.taxiway, x.node])).toEqual([
      ['H', 'n4057398125'],
      ['J', 'n4068921630'],
    ]);
    // From the back of the line, a taxi to 31L runs the whole line to its front hold.
    const back = { node: 'n4057398125', arrivedVia: 'w162541297-n4057398125-n46547996', terminal: null };
    const path = pathOf(resolveRoute(INDEX, taxiOf('taxi 31L via Z'), back));
    expect(path.edges).toEqual(line.edges.slice(3));
    // Joining from Y at its back, it runs the whole line.
    const onF = { node: 'n45357551', arrivedVia: 'w5786477-n460010256-n45357551', terminal: null };
    expect(pathOf(resolveRoute(INDEX, taxiOf('taxi 31L via Y'), onF)).edges).toEqual(line.edges);
    expect(path.destination).toEqual({ kind: 'runway', runwayEnd: '31L', departureLine: 'line31L', holdShort: 'h8025529445' });
  });

  it('has the 4s (3A.14, Q): land 4R by F, FA and E; depart 4L from K (lanes K1 and K2, leaving by K4) and 31L', () => {
    const c = KJFK.configurations.find((x) => x.id === '4s');
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalExits?.map((id) => KJFK.runwayExits.find((x) => x.id === id)?.taxiway), u.exitOrder])).toEqual([
      ['4R', ['arrivals'], ['F', 'FA', 'E'], ['x4R-F', 'x4R-FA', 'x4R-E']],
      ['4L', ['departures'], undefined, undefined],
      ['31L', ['departures'], undefined, undefined],
    ]);
    const lines = KJFK.departureLines.filter((l) => l.runwayEnd === '4L');
    expect(lines.map((l) => [l.id, l.holdShort, l.edges.map((id) => INDEX.edges.get(id)?.name), l.exits.map((x) => x.taxiway)])).toEqual([
      ['line4L', 'h5969626559', ['K', 'K', 'K', 'K', 'K', 'K1'], ['K4']],
      ['line4L-K2', 'h5969626560', ['K2'], ['K']],
    ]);
    const issues = validateAirport(KJFK);
    expect(issues.errors.filter((e) => e.code.startsWith('departure-line') || e.code.startsWith('configuration') || e.code.startsWith('runway-exit'))).toEqual([]);
    expect(issues.warnings.filter((w) => w.code.includes('configuration'))).toEqual([]);
    // From A, right on KE over 13R/31L, K4 to K: a taxi to 4L stays on K to K1's lane; naming K2
    // turns it onto K2's.
    const start = { node: 'n13771028754', arrivedVia: 'w1356437398-n13771028753-n13771028754', terminal: null };
    const index4s = indexAirport(withConfiguration(KJFK, '4s'));
    expect(pathOf(resolveRoute(index4s, taxiOf('taxi 4L via A R:KE K4 K'), start)).destination).toEqual({ kind: 'runway', runwayEnd: '4L', departureLine: 'line4L', holdShort: 'h5969626559' });
    expect(pathOf(resolveRoute(index4s, taxiOf('taxi 4L via A R:KE K4 K K2'), start)).destination).toEqual({ kind: 'runway', runwayEnd: '4L', departureLine: 'line4L-K2', holdShort: 'h5969626560' });
  });

  it('has 22L-22R (runway-configs 3.1, Q at 2.1): land 22L by H, J and Z; depart 22R from E, EE, FB and C, and from E and FB beyond 22R', () => {
    const c = KJFK.configurations.find((x) => x.id === '22L-22R');
    expect(c?.name).toBe('Land 22L, depart 22R');
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalExits?.map((id) => KJFK.runwayExits.find((x) => x.id === id)?.taxiway), u.exitOrder])).toEqual([
      ['22L', ['arrivals'], ['H', 'J', 'Z'], ['x22L-H', 'x22L-J', 'x22L-Z']],
      ['22R', ['departures'], undefined, undefined],
    ]);
    const lines = KJFK.departureLines.filter((l) => l.runwayEnd === '22R');
    expect(lines.map((l) => [l.id, l.holdShort, [...new Set(l.edges.map((id) => INDEX.edges.get(id)?.name))], l.exits.map((x) => x.taxiway)])).toEqual([
      ['line22R', 'h45359194', ['E'], ['C', 'FB']],
      ['line22R-EE', 'h9328929824', ['EE'], ['E']],
      ['line22R-FB', 'h8025526875', ['FB'], ['E']],
      ['line22R-C', 'h8025526874', ['C'], ['E']],
      ['line22R-E-east', 'h8025526877', ['E'], ['Y']],
      ['line22R-FB-east', 'h8025526870', ['FB'], ['Y']],
    ]);
    // Sized in the sim (3.1): 20 takeoffs an hour is what 22R gives with 5 out (metering.ts), and
    // three in four arrivals turn round, so 26 arrivals bring about as many again.
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '22L': 26 }, departuresPerHour: 20 });
  });

  it('has the 22s (runway-configs 3.2, Q at 2.1): land 22L and 22R, 22R by its unnamed exit at 2,204 m, J, then K4, K2 and K1 across 31L; depart 22R, and 31L from K, KD and KE', () => {
    const c = KJFK.configurations.find((x) => x.id === '22s');
    expect(c?.name).toBe('Land 22L and 22R, depart 22R and 31L');
    expect(c?.runways.map((u) => [u.end, u.roles, u.arrivalPriority, u.exitOrder, u.departureLines])).toEqual([
      ['22L', ['arrivals'], undefined, ['x22L-H', 'x22L-J', 'x22L-Z'], undefined],
      ['22R', ['arrivals', 'departures'], undefined, ['x22R-U2204', 'x22R-J', 'x22R-K4', 'x22R-K2', 'x22R-K1'], undefined],
      ['31L', ['departures'], undefined, undefined, ['line31L-K', 'line31L-KD', 'line31L-KE']],
    ]);
    expect(KJFK.runwayExits.filter((x) => x.runwayEnd === '22R').map((x) => x.taxiway ?? null)).toEqual([null, 'J', 'K4', 'K2', 'K1']);
    // Sized in the sim (3.2): 22R interleaved; arrivals first gave no more takeoffs and more stuck planes.
    expect(c?.peakTraffic).toEqual({ arrivalsPerHour: { '22L': 15, '22R': 15 }, departuresPerHour: 30 });
    // Each configuration's 31L lines: the 31s and 4s keep their own; K's three are the 22s' alone.
    const lines31L = (id: string) => indexAirport(withConfiguration(KJFK, id)).airport.departureLines.filter((l) => l.runwayEnd === '31L').map((l) => l.id);
    expect(lines31L('31s')).toEqual(['line31L', 'line31L-JA', 'line31L-JB', 'line31L-Z']);
    expect(lines31L('4s')).toEqual(['line31L', 'line31L-JA', 'line31L-JB', 'line31L-Z']);
    expect(lines31L('22s')).toEqual(['line31L-K', 'line31L-KD', 'line31L-KE']);
  });

  it('resolves "A, then right on KE" to a connected path, on to the Kilo pad over K4 and K', () => {
    // Eastbound on A, arriving at the A/KF junction from the west. KE crosses 13R/31L, K4 meets K
    // at n4057398142, and K leads south to the Kilo pad's lead-in at the K2 junction (Q3).
    const start = { node: 'n13771028754', arrivedVia: 'w1356437398-n13771028753-n13771028754', terminal: null };
    const path = pathOf(resolveRoute(INDEX, taxiOf('taxi pad KILO via A R:KE K4 K'), start));
    expect(path.nodes.slice(0, 4)).toEqual(['n13771028754', 'n1743798183', 'n45369878', 'n5969626554']);
    expect(namesAlong(path.edges)).toEqual(['A', 'KE', 'K4', 'K', '(lead-in)']);
    expectConnected(path);
    // It crosses one runway, 13R/31L, at KE's hold north of it; then passes K4's ILS hold.
    expect(path.holdShorts.map((h) => [h.id, h.kind, h.runways])).toEqual([
      ['h5969626554', 'runway', ['13R/31L']],
      ['h5969626556', 'ils', ['13R/31L']],
    ]);
    expect(path.destination).toEqual({ kind: 'pad', holdingArea: 'kilo', spot: 'x14-kS' });
    // KE only branches off to the right here.
    expect(resolveRoute(INDEX, taxiOf('taxi pad KILO via A L:KE K4 K'), start)).toEqual({ type: 'unable', reason: "taxiway KE doesn't go left from A/KE" });
  });

  it('resolves a taxi to the South Hardstand to a connected path, by each of its entrances (Q9)', () => {
    // Westbound on Q at the Q/Q6 junction.
    const onQ = { node: 'n4057466119', arrivedVia: 'w5786123-n45348120-n4057466119', terminal: null };
    // Every spot is a pull-through (1.14: nothing reverses, so a spot must be left forward).
    // PB's lane crosses the east loop at a junction now, so PB reaches the loop's spot too.
    const cases: [route: string, spot: string][] = [
      ['taxi hardstand via Q Q5', 'x14-sE'],
      ['taxi hardstand via Q PB', 'x14-sE'],
      ['taxi hardstand via Q Q3', 'n4066683435'],
    ];
    for (const [route, spot] of cases) {
      const path = pathOf(resolveRoute(INDEX, taxiOf(route), onQ));
      expectConnected(path);
      expect(path.destination, route).toEqual({ kind: 'hardstand', holdingArea: 'south', spot });
    }
    // Q's default spoken names reach it too ("South Hardstand", "hardstand").
    const named: Taxi = { type: 'taxi', to: { kind: 'hardstand', name: 'SOUTH HARDSTAND' }, via: [{ taxiway: 'Q', turn: null }, { taxiway: 'Q5', turn: null }], holdShort: [] };
    expect(pathOf(resolveRoute(INDEX, named, onQ)).destination).toEqual({ kind: 'hardstand', holdingArea: 'south', spot: 'x14-sE' });
  });

  it("resolves a taxi to the company hangar (no name) by the aircraft's airline to a connected path (Q10)", () => {
    // Delta: north on S, then the stand west of S by the Delta hangar.
    const onS = { node: 'n12546344190', arrivedVia: 'w5786731-n45365993-n12546344190', terminal: null, airline: 'DAL' };
    const delta = pathOf(resolveRoute(INDEX, taxiOf('taxi hangar via S'), onS));
    expectConnected(delta);
    expect(delta.destination).toEqual({ kind: 'hangar', hangar: 'hgDAL', spot: 'n12546344193' });
    // JetBlue: off B onto TT (Q14's name for the stub), which leads to the JetBlue hangar.
    const onB = { node: 'n45295620', arrivedVia: 'w162535324-n45295620-n45295623', terminal: null, airline: 'JBU' };
    const jetblue = pathOf(resolveRoute(INDEX, taxiOf('taxi hangar via TT'), onB));
    expectConnected(jetblue);
    expect(namesAlong(jetblue.edges)).toEqual(['TT', '(lead-in)']);
    expect(jetblue.destination).toEqual({ kind: 'hangar', hangar: 'hgJBU', spot: 'n4058675894' });
    // Another company's hangar isn't on that way in; an airline with none is unable.
    expect(resolveRoute(INDEX, taxiOf('taxi hangar via S'), { ...onS, airline: 'JBU' })).toEqual({ type: 'unable', reason: "taxiway S doesn't lead to the JBU hangar in the direction of travel" });
    expect(resolveRoute(INDEX, taxiOf('taxi hangar via S'), { ...onS, airline: 'BAW' })).toEqual({ type: 'unable', reason: 'no company hangar for BAW at KJFK' });
  });

  it('resolves "B, then F" over the unnamed fillet between them (Q6: unnamed connectors count as turns)', () => {
    // On B, coming up to F: an unnamed fillet cuts the corner to the right, toward T5.
    const onB = { node: 'n45298965', arrivedVia: 'w5786355-n5326590639-n45298965', terminal: null };
    const path = pathOf(resolveRoute(INDEX, taxiOf('taxi ramp T5 via B F'), onB));
    expectConnected(path);
    expect(namesAlong(path.edges)).toEqual(['B', '(connector)', 'F']);
    expect(path.destination).toEqual({ kind: 'ramp', terminal: 'T5', rampHandoff: 'rhF' });
    expect(pathOf(resolveRoute(INDEX, taxiOf('taxi ramp T5 via B R:F'), onB)).edges).toEqual(path.edges);
    expect(resolveRoute(INDEX, taxiOf('taxi ramp T5 via B L:F'), onB)).toMatchObject({ type: 'unable' });
  });

  it('refuses "A, then B" at HB: the link between them is HB, so it has to be said (runway-configs 1.4, Q)', () => {
    const onA = { node: 'n4057398094', arrivedVia: 'w1356437398-n1743802427-n4057398094', terminal: null };
    expect(resolveRoute(INDEX, taxiOf('taxi ramp T5 via A B F'), onA)).toEqual({ type: 'unable', reason: "taxiways A and B don't meet" });
  });

  it('has the Kilo and Zulu pads and the penalty box by their spoken names (Q3–Q5)', () => {
    const answers = (kind: string, names: string[]) =>
      KJFK.holdingAreas.filter((a) => a.kind === kind).map((a) => [a.id, a.spots.length, names.every((n) => [a.name, ...(a.spokenNames ?? [])].map((x) => x.toLowerCase()).includes(n))]);
    expect(answers('pad', ['kilo pad'])).toEqual([['kilo', 1, true], ['zulu', 1, false]]);
    expect(answers('pad', ['zulu pad'])).toEqual([['kilo', 1, false], ['zulu', 1, true]]);
    expect(answers('penaltyBox', ['penalty box', 'quebec box'])).toEqual([['quebec', 3, true]]);
    // Down Z from the back of the 31L line, round the 31L end, to the Zulu pad.
    const back = { node: 'n4057398125', arrivedVia: 'w162541297-n4057398125-n46547996', terminal: null };
    expect(pathOf(resolveRoute(INDEX, taxiOf('taxi pad ZULU via Z'), back)).destination).toEqual({ kind: 'pad', holdingArea: 'zulu', spot: 'x14-zT' });
    // Along Q onto Q2, to a de-icing stand of the penalty box.
    const onQ = { node: 'n4057466119', arrivedVia: 'w5786123-n45348120-n4057466119', terminal: null };
    const box = pathOf(resolveRoute(INDEX, taxiOf('taxi penalty via Q Q2'), onQ));
    expectConnected(box);
    expect(box.destination).toEqual({ kind: 'penalty-box', holdingArea: 'quebec', spot: 'n14158137954' });
  });
});

describe('KJFK holding areas: no way in to a spot that can\'t be left (1.14: nothing reverses)', () => {
  // Q6 joined South's PB link at its far end, so "via Q Q6" reached the PB spot from the side it
  // can't be left from (Q, 2026-11-17: that spot dropped). Generally: from every way onto each
  // named taxiway that meets an area's lanes, a taxi to the area that resolves lands on a spot the
  // router can leave for every terminal entrance.
  it('taxi hardstand via Q Q6 lands on a spot it can leave, for every terminal entrance (it reached the PB spot, which it couldn\'t)', () => {
    const onQ = { node: 'n4057466119', arrivedVia: 'w5786123-n45348120-n4057466119', terminal: null };
    const path = pathOf(resolveRoute(INDEX, taxiOf('taxi hardstand via Q Q6'), onQ));
    // Q6 isn't one of South's entrances, but it joins the PB link: through the junction with the
    // east loop, it now ends at the loop's spot.
    expect(path.destination).toEqual({ kind: 'hardstand', holdingArea: 'south', spot: 'x14-sE' });
    const last = path.edges.at(-1) ?? null;
    const stuck = KJFK.terminals.flatMap((t) =>
      KJFK.rampHandoffs
        .filter((h) => h.terminals?.includes(t.id))
        .filter((h) => !findRoute(INDEX, { node: 'x14-sE', arrivedVia: last, terminal: t.id }, { kind: 'ramp', terminal: t.id, handoff: h.id }, null))
        .map((h) => `${t.id} ${h.name}`),
    );
    expect(stuck).toEqual([]);
  });

  it('every resolving way in, by each taxiway that meets an area, lands on a spot that can be left for every terminal entrance', () => {
    const failures: string[] = [];
    for (const area of KJFK.holdingAreas) {
      // The area's lanes: its spots and the unnamed taxiway edges joining them.
      const lanes = new Set<string>(area.spots);
      for (const queue = [...area.spots]; queue.length > 0; ) {
        const node = queue.pop() ?? '';
        for (const e of edgesAt(INDEX, node)) {
          if (e.kind !== 'taxiway' || e.name !== undefined || e.closed !== undefined) continue;
          const other = otherEnd(e, node);
          if (!lanes.has(other)) queue.push(other), lanes.add(other);
        }
      }
      const goal = goalText(INDEX, { kind: 'holding', area: area.id });
      for (const node of lanes) {
        for (const e of edgesAt(INDEX, node)) {
          if (e.kind !== 'taxiway' || e.name === undefined) continue;
          const outer = otherEnd(e, node);
          for (const arrived of edgesAt(INDEX, outer)) {
            if (arrived.id === e.id || arrived.kind === 'runway' || arrived.closed !== undefined) continue;
            // Not from a dead end (Q1's tip): no route goes through one, so nothing arrives from it.
            if (edgesAt(INDEX, otherEnd(arrived, outer)).length < 2) continue;
            const route = `taxi ${goal} via ${e.name}`;
            const result = resolveRoute(INDEX, taxiOf(route), { node: outer, arrivedVia: arrived.id, terminal: null });
            if (result.type !== 'path' || result.destination.kind !== area.kind.replace('penaltyBox', 'penalty-box')) continue;
            const spot = 'spot' in result.destination ? result.destination.spot : null;
            if (spot === null) continue;
            const last = result.edges.at(-1) ?? null;
            for (const t of KJFK.terminals) {
              for (const h of KJFK.rampHandoffs.filter((r) => r.terminals?.includes(t.id))) {
                if (!findRoute(INDEX, { node: spot, arrivedVia: last, terminal: t.id }, { kind: 'ramp', terminal: t.id, handoff: h.id }, null)) {
                  failures.push(`${route} (from ${outer} via ${arrived.id}) → ${spot}: no way out to ${t.id} ${h.name}`);
                }
              }
            }
          }
        }
      }
    }
    expect(failures, `${failures.length} failures`).toEqual([]);
  }, 120_000);
});

/** The taxi instruction of a terse command written without its callsign. */
function taxiOf(text: string): Taxi {
  const parsed = parseTerse(`TST1 ${text}`);
  if (!parsed.ok) throw new Error(`'${text}' doesn't parse: ${parsed.error.message}`);
  const [instruction] = parsed.command.type === 'transmission' ? parsed.command.instructions : [];
  if (instruction?.type !== 'taxi') throw new Error(`'${text}' is not a taxi instruction`);
  return instruction;
}

function distanceToLine(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Point, line[i] as Point];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}
