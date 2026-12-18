import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import disconnectedTaxiway from './__fixtures__/disconnected-taxiway.overrides.json' with { type: 'json' };
import orphanHoldShort from './__fixtures__/orphan-hold-short.overrides.json' with { type: 'json' };
import unreachableGate from './__fixtures__/unreachable-gate.overrides.json' with { type: 'json' };
import { indexAirport } from './graph.ts';
import { loadAirport } from './load.ts';
import { rampReach, validateAirport, type ValidationIssue } from './validate.ts';

const format = (issues: ValidationIssue[]) => issues.map((i) => `${i.code}: ${i.message}`);
const codes = (issues: ValidationIssue[]) => issues.map((i) => i.code);

describe('TEST airport', () => {
  it('loads and passes validation with no errors or warnings', () => {
    const result = validateAirport(loadAirport(testAirport));
    expect(format(result.errors)).toEqual([]);
    expect(format(result.warnings)).toEqual([]);
    expect(result.ok).toBe(true);
  });

  const airport = loadAirport(testAirport);
  const index = indexAirport(airport);

  it('has every gate reachable from a ramp entrance serving its terminal, and able to reach a ramp edge', () => {
    expect(airport.gates.length).toBeGreaterThanOrEqual(4);
    expect(new Set(airport.gates.map((g) => g.terminal)).size).toBe(2);
    const serves = (terminals: string[] | undefined, t: string) => terminals === undefined || terminals.includes(t);
    for (const gate of airport.gates) {
      const entrances = airport.rampHandoffs.filter((h) => h.use !== 'departures' && serves(h.terminals, gate.terminal));
      const edges = airport.rampHandoffs.filter((h) => h.use !== 'arrivals' && serves(h.terminals, gate.terminal));
      expect(entrances.some((h) => rampReach(index, h.node).has(gate.node)), `${gate.id} from an entrance`).toBe(true);
      expect(edges.some((h) => rampReach(index, h.node).has(gate.node)), `${gate.id} to a ramp edge`).toBe(true);
    }
  });

  it('has every runway hold-short tied to at least one existing runway, with all four kinds present', () => {
    const runwayIds = new Set(airport.runways.map((r) => r.id));
    for (const h of airport.holdShorts) {
      if (h.kind === 'intermediate') {
        expect(h.runways, h.id).toEqual([]);
      } else {
        expect(h.runways.length, h.id).toBeGreaterThanOrEqual(1);
        for (const r of h.runways) expect(runwayIds.has(r), `${h.id} → ${r}`).toBe(true);
      }
    }
    expect(new Set(airport.holdShorts.map((h) => h.kind))).toEqual(new Set(['runway', 'ils', 'lahso', 'intermediate']));
    // The hold on J, next to the runway intersection, protects both runways.
    expect(airport.holdShorts.find((h) => h.id === 'hJ')?.runways).toEqual(['9/27', '18/36']);
  });

  it('has every departure line with at least one exit, and 27 with two in order', () => {
    expect(airport.departureLines.length).toBeGreaterThanOrEqual(1);
    for (const line of airport.departureLines) expect(line.exits.length, line.id).toBeGreaterThanOrEqual(1);
    expect(airport.departureLines.find((l) => l.runwayEnd === '27')?.exits.map((x) => x.taxiway)).toEqual(['P1', 'P2']);
  });

  it('has a configuration where one runway takes arrivals and departures', () => {
    expect(airport.configurations.length).toBeGreaterThanOrEqual(2);
    const west = airport.configurations.find((c) => c.id === 'west');
    expect(west?.runways.find((u) => u.end === '27')?.roles).toEqual(['arrivals', 'departures']);
  });

  it('has a numeric ramp lane, check-in names, a closed segment, a pad, a penalty box, a hardstand and a hangar', () => {
    expect(airport.edges.some((e) => e.kind === 'rampLane' && e.name === '7')).toBe(true);
    expect(airport.rampHandoffs.map((h) => h.name)).toEqual(['7', 'TB', 'TC']);
    expect(airport.edges.filter((e) => e.closed).map((e) => e.id)).toEqual(['cHS-bC']);
    expect(new Set(airport.holdingAreas.map((h) => h.kind))).toEqual(new Set(['pad', 'penaltyBox', 'hardstand']));
    expect(airport.holdingAreas.find((h) => h.kind === 'hardstand')?.entrances).toEqual(['G']);
    expect(airport.hangars.map((h) => [h.id, h.airlines])).toEqual([['hangarDAL', ['DAL']]]);
  });
});

describe('checks (one change to TEST each)', () => {
  const check = (overrides: Record<string, unknown>) =>
    validateAirport(loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', ...overrides }));

  it('rejects a departure line with no exits', () => {
    const r = check({ departureLines: { patch: [{ id: 'line9', exits: [] }] } });
    expect(codes(r.errors)).toEqual(['departure-line-no-exits']);
    expect(r.errors[0]?.message).toContain('departure line "line9" (runway 9) has no exits');
  });

  it('rejects departure-line exits listed out of order', () => {
    const line = testAirport.departureLines.find((l) => l.id === 'line27');
    const r = check({ departureLines: { patch: [{ id: 'line27', exits: [...(line?.exits ?? [])].reverse() }] } });
    expect(codes(r.errors)).toEqual(['departure-line-exits-out-of-order']);
  });

  it('rejects a departure-line exit that leads onto the runway', () => {
    const line = testAirport.departureLines.find((l) => l.id === 'line27');
    const exits = [...(line?.exits ?? []), { taxiway: 'A9', node: 'a9H', edge: 'a9H-r1E' }];
    const r = check({ departureLines: { patch: [{ id: 'line27', exits }] } });
    expect(codes(r.errors)).toEqual(['departure-line-exit-onto-runway']);
  });

  it('rejects a way onto a runway with no runway hold-short', () => {
    const r = check({ holdShorts: { remove: ['hCN'] } });
    expect(codes(r.errors)).toEqual(['runway-entry-unprotected']);
    expect(r.errors[0]?.ids).toEqual(['9/27', 'cHN-r1C']);
  });

  it('rejects a hold-short on the centerline of the runway it protects', () => {
    const r = check({ holdShorts: { patch: [{ id: 'hCN', node: 'r1C', towardEdge: 'r1C-rX' }] } });
    expect(codes(r.errors)).toEqual(['hold-short-on-runway', 'runway-entry-unprotected']);
  });

  it('rejects a hold-short naming a runway that does not exist', () => {
    const r = check({ holdShorts: { patch: [{ id: 'hF', runways: ['99/27'] }] } });
    expect(codes(r.errors)).toEqual(['unknown-reference', 'runway-entry-unprotected']);
    expect(r.errors[0]?.message).toBe('hold-short "hF" refers to unknown runway "99/27"');
  });

  it("requires an approach hold to name an end of a runway it lists, and only an approach hold (runway-configs 3.3: it binds only where that end lands)", () => {
    const named = codes(check({ holdShorts: { patch: [{ id: 'hF', kind: 'approach', approachEnd: '36' }] } }).errors);
    expect(codes(check({ holdShorts: { patch: [{ id: 'hF', kind: 'approach' }] } }).errors)).toEqual(['hold-short-approach-end', ...named]);
    const elsewhere = check({ holdShorts: { patch: [{ id: 'hF', kind: 'approach', approachEnd: '27' }] } }).errors;
    expect(codes(elsewhere)).toEqual(['hold-short-approach-end', ...named]);
    expect(elsewhere[0]?.message).toBe('hold-short "hF" (kind "approach") guards the approach to "27", not an end of a runway it lists (18/36); name the runway end whose approach it guards in "approachEnd"');
    expect(codes(check({ holdShorts: { patch: [{ id: 'hF', approachEnd: '36' }] } }).errors)).toEqual(['hold-short-approach-end']);
  });

  it('rejects an intermediate hold that lists runways', () => {
    const r = check({ holdShorts: { patch: [{ id: 'hDI', runways: ['9/27'] }] } });
    expect(codes(r.errors)).toEqual(['hold-short-intermediate-with-runway']);
  });

  it('ignores closed edges for reachability: closing ramp lane 7 strands T1', () => {
    const r = check({ edges: { patch: [{ id: 'rb7-l7A', closed: { reason: 'test' } }] } });
    expect(codes(r.errors)).toEqual(['disconnected-network', 'gate-unreachable', 'gate-unreachable', 'gate-unreachable']);
    expect(r.errors[0]?.message).toContain('only through closed edge(s) "rb7-l7A"');
    expect(r.errors.slice(1).map((e) => e.ids[0])).toEqual(['T1-1', 'T1-2', 'T1-3']);
  });

  it('rejects a broken runway centerline', () => {
    const r = check({ edges: { remove: ['r1D-r1C'] } });
    expect(codes(r.errors)).toEqual(['runway-centerline-invalid']);
    expect(r.errors[0]?.message).toContain('stops at node "r1D"');
  });

  it("rejects a runway exit's clear point (clearOf, 3A.14) that isn't on its own taxiway; accepts one that is", () => {
    expect(codes(check({ runwayExits: { patch: [{ id: 'x27C', clearOf: 'aD' }] } }).errors)).toEqual(['runway-exit-clear-of-off-taxiway']);
    expect(codes(check({ runwayExits: { patch: [{ id: 'x27C', clearOf: 'cHN' }] } }).errors)).toEqual([]);
  });

  it('rejects a runway exit whose name does not match its edge', () => {
    const r = check({ runwayExits: { patch: [{ id: 'x27C', taxiway: 'D' }] } });
    expect(codes(r.errors)).toEqual(['runway-exit-name-mismatch']);
  });

  it('rejects runway designators with a leading zero (FAA style, as the terse parser writes them)', () => {
    const r = check({ runways: { patch: [{ id: '18/36', ends: [{ designator: '18', node: 'r2N' }, { designator: '036', node: 'r2S' }] }] } });
    expect(codes(r.errors)).toContain('runway-designator-invalid');
  });

  it('rejects a configuration that uses both ends of one runway', () => {
    const r = check({ configurations: { patch: [{ id: 'east', runways: [{ end: '9', roles: ['departures'] }, { end: '27', roles: ['arrivals'] }] }] } });
    expect(codes(r.errors)).toEqual(['configuration-runway-repeated']);
  });

  it('rejects a configuration landing on an end with no exits, or on an unknown end', () => {
    const noExits = check({ configurations: { patch: [{ id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'] }, { end: '36', roles: ['arrivals'], arrivalExits: [] }] }] } });
    expect(codes(noExits.errors)).toEqual(['configuration-arrival-end-without-exits']);
    // Its peak traffic follows the runways (3A.3), so only the unknown end is wrong.
    const unknown = check({ configurations: { patch: [{ id: 'west', runways: [{ end: '31L', roles: ['arrivals', 'departures'] }], peakTraffic: { arrivalsPerHour: { '31L': 8 }, departuresPerHour: 24 } }] } });
    expect(codes(unknown.errors)).toEqual(['unknown-reference']);
  });

  it("rejects an exit order on an end not landing arrivals, naming an exit tower doesn't use there, or naming one twice; accepts one that's right (3A.13)", () => {
    const west = (r27: object, peak: object = {}) => check({ configurations: { patch: [{ id: 'west', runways: [{ end: '27', ...r27 }, { end: '36', roles: ['arrivals'], arrivalExits: ['x36F'] }], ...peak }] } });
    const both = { roles: ['arrivals', 'departures'], arrivalExits: ['x27C', 'x27DN', 'x27DS'] };
    // Its peak traffic follows the runways (3A.3): 27 no longer lands.
    const departing = { peakTraffic: { arrivalsPerHour: { '36': 8 }, departuresPerHour: 24 } };
    expect(codes(west({ roles: ['departures'], exitOrder: ['x27C'] }, departing).errors)).toEqual(['configuration-exit-order-without-arrivals']);
    // x27J is 27's, but not one of the exits tower uses there; x36F is 36's.
    expect(codes(west({ ...both, exitOrder: ['x27C', 'x27J', 'x36F'] }).errors)).toEqual(['configuration-exit-order-unused', 'configuration-exit-order-unused']);
    expect(codes(west({ ...both, exitOrder: ['x27C', 'xNONE'] }).errors)).toEqual(['unknown-reference']);
    expect(codes(west({ ...both, exitOrder: ['x27C', 'x27DN', 'x27C'] }).errors)).toEqual(['configuration-exit-order-repeated']);
    expect(codes(west({ ...both, exitOrder: ['x27DN', 'x27C'] }).errors)).toEqual([]);
  });

  it("rejects a configuration's departureLines that are unknown, for another end, listed twice, or on an end with no departures (runway-configs 2.3)", () => {
    const west = (r27: object, peak: object = {}) =>
      check({ configurations: { patch: [{ id: 'west', runways: [{ end: '27', ...r27 }, { end: '36', roles: ['arrivals'], arrivalExits: ['x36F'] }], ...peak }] } });
    const both = { roles: ['arrivals', 'departures'], arrivalExits: ['x27C', 'x27DN', 'x27DS'] };
    expect(codes(west({ ...both, departureLines: ['line27'] }).errors)).toEqual([]);
    expect(codes(west({ ...both, departureLines: ['line27', 'lineNONE'] }).errors)).toEqual(['unknown-reference']);
    const wrongEnd = west({ ...both, departureLines: ['line27', 'line9'] });
    expect(codes(wrongEnd.errors)).toEqual(['configuration-line-wrong-end']);
    expect(wrongEnd.errors[0]?.message).toBe('configuration "west" runway 27: departure line "line9" serves runway 9, not 27');
    expect(codes(west({ ...both, departureLines: ['line27', 'line27'] }).errors)).toEqual(['configuration-line-repeated']);
    expect(codes(west({ roles: ['arrivals'], arrivalExits: ['x27C'], departureLines: ['line27'] }).errors)).toEqual(['configuration-lines-without-departures']);
    // None at all: nowhere to depart from, as for an end with no line defined.
    expect(codes(west({ ...both, departureLines: [] }).warnings)).toEqual(['configuration-departure-end-without-line']);
  });

  it('rejects arrival priority on a runway without both roles, and accepts it with both (1.14a)', () => {
    const one = check({ configurations: { patch: [{ id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'] }, { end: '36', roles: ['arrivals'], arrivalPriority: true }] }] } });
    expect(codes(one.errors)).toEqual(['configuration-priority-without-both-roles']);
    expect(one.errors[0]?.message).toContain('sets arrivalPriority but doesn\'t take both arrivals and departures');
    const both = check({ configurations: { patch: [{ id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'], arrivalPriority: true }, { end: '36', roles: ['arrivals'] }] }] } });
    expect(codes(both.errors)).toEqual([]);
  });

  it("checks a configuration's peak traffic (3A.3): a rate for each arrival end and no other, and every rate above 0", () => {
    const peak = (arrivalsPerHour: Record<string, number>, departuresPerHour = 24) => check({ configurations: { patch: [{ id: 'west', peakTraffic: { arrivalsPerHour, departuresPerHour } }] } });
    expect(codes(peak({ '27': 8, '36': 8 }).errors)).toEqual([]);
    const other = peak({ '27': 8, '36': 8, '9': 4 });
    expect(codes(other.errors)).toEqual(['configuration-peak-traffic-invalid']);
    expect(other.errors[0]?.message).toContain('9');
    expect(codes(peak({ '27': 8 }).errors)).toEqual(['configuration-peak-traffic-invalid']);
    expect(codes(peak({ '27': 8, '36': 0 }).errors)).toEqual(['configuration-peak-traffic-invalid']);
    expect(codes(peak({ '27': 8, '36': 8 }, 0).errors)).toEqual(['configuration-peak-traffic-invalid']);
  });

  it('rejects a default configuration that does not exist', () => {
    const r = check({ set: { defaultConfiguration: 'north' } });
    expect(codes(r.errors)).toEqual(['unknown-reference']);
    expect(r.errors[0]?.message).toContain('defaultConfiguration refers to unknown configuration "north"');
  });

  it('warns when there are configurations but no default', () => {
    const r = check({ set: { defaultConfiguration: null } });
    expect(format(r.errors)).toEqual([]);
    expect(codes(r.warnings)).toEqual(['no-default-configuration']);
    expect(r.ok).toBe(true);
  });

  it('rejects duplicate ids in a base file', () => {
    const first = testAirport.nodes[0];
    const r = validateAirport(loadAirport({ ...testAirport, nodes: [...testAirport.nodes, first] }));
    expect(codes(r.errors)).toEqual(['duplicate-id']);
    expect(r.errors[0]?.ids).toEqual(['r1W']);
  });
});

describe('hardstands, spoken names and hangars (PLAN 1.5 stage b)', () => {
  const check = (overrides: Record<string, unknown>) =>
    validateAirport(loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', ...overrides }));

  it('rejects a hardstand with no entrances', () => {
    const r = check({ holdingAreas: { patch: [{ id: 'hardstand', entrances: null }] } });
    expect(format(r.errors)).toEqual([
      'holding-area-no-entrances: holding area "hardstand" ("South hardstand") is a hardstand but lists no entrances; list the taxiways it is entered from in "entrances"',
    ]);
  });

  it("rejects an entrance that isn't a taxiway, or from which no spot is reached over unnamed taxiway edges", () => {
    const r = check({ holdingAreas: { patch: [{ id: 'hardstand', entrances: ['G', 'B', 'ZZ'] }] } });
    expect(format(r.errors)).toEqual([
      'holding-area-entrance-invalid: holding area "hardstand" ("South hardstand"): no spot is reached from taxiway B over open, unnamed taxiway edges (the area\'s lead-in); remove the entrance or connect it',
      'holding-area-entrance-invalid: holding area "hardstand" ("South hardstand"): entrance "ZZ" is not a taxiway',
    ]);
  });

  it('rejects a holding spot that only ramp lanes reach', () => {
    const r = check({ edges: { patch: [{ id: 'gS-hsS1', kind: 'rampLane' }] } });
    expect(format(r.errors)).toEqual([
      'holding-spot-unreachable: holding area "hardstand" ("South hardstand"): spot "hsS1" can\'t be reached from a named taxiway over open taxiway edges; ground taxis aircraft to it, so its lead-in must be taxiway edges',
    ]);
  });

  it("rejects a hangar spot that's reached only through a ramp handoff (the ramp's area, not a lead-in)", () => {
    const r = check({ hangars: { add: [{ id: 'hgB', name: 'B hangar', airlines: [], spots: ['g3'] }] } });
    expect(format(r.errors)).toEqual([
      'hangar-spot-unreachable: hangar "hgB" ("B hangar"): spot "g3" can\'t be reached from a named taxiway over open taxiway edges and its own lead-ins (ramp lanes that pass no ramp handoff)',
    ]);
  });

  it('rejects an airline with two company hangars', () => {
    const r = check({ hangars: { add: [{ id: 'hgY', name: 'Y hangar', airlines: ['DAL'], spots: ['hgD'] }] } });
    expect(format(r.errors)).toEqual([
      'hangar-airline-repeated: airline "DAL" has two company hangars, "hangarDAL" and "hgY"; a taxi to "the company hangar" must mean one',
    ]);
  });

  it('rejects two areas of one kind answering to the same name (id, name or spoken name, ignoring case)', () => {
    const r = check({ holdingAreas: { patch: [{ id: 'padWest', spokenNames: ['north PAD'] }] } });
    expect(format(r.errors)).toEqual([
      'holding-area-name-repeated: holding areas "padNorth" and "padWest" (both kind "pad") both answer to "north pad"; a taxi to a named pad must mean one',
    ]);
  });

  it('accepts an unnamed runway exit (no "taxiway") along an unnamed edge, and still rejects a name mismatch', () => {
    const exit = { nodes: { add: [{ id: 'xu', x: 1560, y: -60 }] }, edges: { add: [{ id: 'r1E-xu', kind: 'taxiway', from: 'r1E', to: 'xu' }] } };
    expect(format(check({ ...exit, runwayExits: { add: [{ id: 'x9u', runwayEnd: '9', node: 'r1E', edge: 'r1E-xu' }] } }).errors)).toEqual([]);
    expect(format(check({ ...exit, runwayExits: { add: [{ id: 'x9u', runwayEnd: '9', taxiway: 'U', node: 'r1E', edge: 'r1E-xu' }] } }).errors)).toEqual([
      'runway-exit-name-mismatch: runway exit "x9u" is called "U" but its edge "r1E-xu" is named nothing',
    ]);
  });
});

describe('broken fixtures', () => {
  it('rejects a disconnected taxiway, naming it', () => {
    const result = validateAirport(loadAirport(testAirport, disconnectedTaxiway));
    expect(codes(result.errors)).toEqual(['disconnected-network']);
    expect(result.errors[0]?.message).toContain('taxiway "Z"');
    expect(result.errors[0]?.ids).toEqual(['zW-zE']);
    expect(format(result.warnings)).toEqual([]);
    expect(result.ok).toBe(false);
  });

  it('rejects an orphan hold-short (no runway), naming it', () => {
    const result = validateAirport(loadAirport(testAirport, orphanHoldShort));
    expect(codes(result.errors)).toEqual(['hold-short-no-runway']);
    expect(result.errors[0]?.message).toContain('hold-short "hOrphan"');
    expect(format(result.warnings)).toEqual([]);
  });

  it('rejects an unreachable gate, naming it and the undeclared boundary', () => {
    const result = validateAirport(loadAirport(testAirport, unreachableGate));
    expect(codes(result.errors)).toEqual(['gate-unreachable']);
    expect(result.errors[0]?.message).toContain('gate "T2-U1"');
    expect(result.errors[0]?.message).toContain('"aJ"');
    expect(codes(result.warnings)).toEqual(['ramp-boundary-undeclared']);
    expect(result.warnings[0]?.ids).toEqual(['aJ']);
  });
});
