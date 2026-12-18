// The test bot's one-way flows (PLAN 1.14; Q, 2026-11-17): KJFK's A clockwise, B counter-clockwise.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { edgesAt, indexAirport, otherEnd, withConfiguration, type AirportIndex } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import type { NodeId } from '../../airport/types.ts';
import { configuredExits, flowRules, type FlowRules } from './flows.ts';
import { KJFK_FLOWS } from './kjfk-flows.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
const RULES = flowRules(KJFK, KJFK_FLOWS, configuredExits(KJFK));

/**
 * Twice the signed area of the loop got by walking ring `name` the way `rules` allows (x east,
 * y north): negative is clockwise. Throws if the allowed way isn't one way round.
 */
function allowedWalkArea(index: AirportIndex, rules: FlowRules, name: string): number {
  const ring = index.airport.edges.filter((e) => e.kind === 'taxiway' && e.name === name);
  const first = ring[0];
  if (!first) throw new Error(`no taxiway ${name}`);
  const start: NodeId = rules.allowed(first.id, first.from) ? first.from : first.to;
  let [node, via, area, steps] = [start, first.id, 0, 0];
  do {
    const edge = index.edges.get(via);
    if (!edge) throw new Error(via);
    if (!rules.allowed(via, node) && via !== first.id) throw new Error(`${name}: ${via} isn't allowed from ${node}`);
    const to = otherEnd(edge, node);
    const [a, b] = [index.nodes.get(node), index.nodes.get(to)];
    if (!a || !b) throw new Error(via);
    area += a.x * b.y - b.x * a.y;
    node = to;
    steps++;
    const next = edgesAt(index, node).filter((e) => e.kind === 'taxiway' && e.name === name && e.id !== via);
    const onward = next[0];
    if (next.length !== 1 || !onward) throw new Error(`${name} isn't a simple loop at ${node}`);
    via = onward.id;
  } while (node !== start && steps <= ring.length);
  if (node !== start) throw new Error(`${name}: the walk didn't close`);
  return area;
}

describe('KJFK one-way flows (Q, 2026-11-17)', () => {
  it('A is taken clockwise and B counter-clockwise', () => {
    expect(allowedWalkArea(KJFK, RULES, 'A')).toBeLessThan(0);
    expect(allowedWalkArea(KJFK, RULES, 'B')).toBeGreaterThan(0);
  });

  it("forbids one direction of each ring edge (A 48, B 57), except A/VA's 21 m for T7's VA, both ways", () => {
    const ring = (name: string) => RULES.forbidden.filter((f) => f.why === 'ring' && f.taxiway === name).length;
    expect([ring('A'), ring('B')]).toEqual([47, 57]);
    const ex = 'w1356437398-n5326590474-n1744034741';
    expect([RULES.allowed(ex, 'n5326590474'), RULES.allowed(ex, 'n1744034741')]).toEqual([true, true]);
  });

  it("never goes into an arrival exit's way out toward the runway: 31R's U2, its lead-off and the stretch of U2 beyond", () => {
    // x31R-U2 leaves 13L/31R at n45294540; its way out runs n45294540 → n8025529413 → n45294530 (U/U2).
    const [lead, beyond] = ['w5784737-n8025529413-n45294540', 'w5784737-n45294530-n8025529413'];
    expect([RULES.allowed(lead, 'n8025529413'), RULES.allowed(beyond, 'n45294530')]).toEqual([false, false]);
    expect([RULES.allowed(lead, 'n45294540'), RULES.allowed(beyond, 'n8025529413')]).toEqual([true, true]);
    expect(RULES.forbidden.filter((f) => f.why === 'way-out' && (f.edge === lead || f.edge === beyond))).toHaveLength(2);
  });

  it('pairs Q with B beside it south of B/Q: a use of either is a use of the other the same way (1.14, C3 seed 1 at B/Q)', () => {
    // B/Q is n45345623, A/MB/Q n1743999301, B/MB/P n45349123. Both edges leave B/Q south-east.
    const [q, b] = ['w5786123-n1743999301-n45345623', 'w5786355-n45349123-n45345623'];
    expect(RULES.alongside(q, 'n45345623')).toEqual([{ edge: b, from: 'n45345623' }]);
    expect(RULES.alongside(q, 'n1743999301')).toEqual([{ edge: b, from: 'n45349123' }]);
    expect(RULES.alongside(b, 'n45345623')).toEqual([{ edge: q, from: 'n45345623' }]);
    expect(RULES.alongside(b, 'n45349123')).toEqual([{ edge: q, from: 'n1743999301' }]);
    // Both ways along Q stay allowed: the pair sequences, it doesn't forbid.
    expect([RULES.allowed(q, 'n45345623'), RULES.allowed(q, 'n1743999301')]).toEqual([true, true]);
  });

  it("avoids the connector beside F west of the F/A junction in the 4s, both ways, and only there (3A.14: two 4R arrivals met side by side, 21.7 m apart)", () => {
    const connector = 'w403530912-n4058789627-n9328972991';
    const index4s = indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s'));
    const rules4s = flowRules(index4s, KJFK_FLOWS, configuredExits(index4s));
    expect([rules4s.allowed(connector, 'n9328972991'), rules4s.allowed(connector, 'n4058789627')]).toEqual([false, false]);
    expect([RULES.allowed(connector, 'n9328972991'), RULES.allowed(connector, 'n4058789627')]).toEqual([true, true]);
  });

  it('avoids J between J/K and B/J in the 22s, both ways, and only there (runway-configs 3.2: 22R arrivals up J met 31L departures from B onto K, seeds 1 and 2)', () => {
    const j = 'w5786911-n1743802426-n45354745';
    const index22s = indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22s'));
    const rules22s = flowRules(index22s, KJFK_FLOWS, configuredExits(index22s));
    expect([rules22s.allowed(j, 'n1743802426'), rules22s.allowed(j, 'n45354745')]).toEqual([false, false]);
    expect([RULES.allowed(j, 'n1743802426'), RULES.allowed(j, 'n45354745')]).toEqual([true, true]);
  });

  it('fails loudly for an alongside pair naming a node off its edge', () => {
    const [q, b] = ['w5786123-n1743999301-n45345623', 'w5786355-n45349123-n45345623'];
    const off = { ...KJFK_FLOWS, alongside: [{ a: { edge: q, from: 'n45345623' }, b: { edge: b, from: 'n0' }, reason: 'off' }] };
    expect(() => flowRules(KJFK, off, configuredExits(KJFK))).toThrow(`alongside pair (off): n0 isn't an end of ${b}`);
  });
});
