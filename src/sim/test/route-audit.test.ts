// The junction audit (route-audit.ts) at KJFK: that it finds the failures already known, and leaves
// nothing unclassified. What each failure should become is Q's triage (runway-configs 1.2).

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { KJFK_ROUTE_VERDICTS } from './kjfk-route-verdicts.ts';
import { auditTrips, auditTurns, checkVerdicts, joinedBy, TURN_CLASSES } from './route-audit.ts';

const AIRPORT = loadAirport(kjfkBase, kjfkOverrides);
const KJFK = indexAirport(AIRPORT);
const TURNS = auditTurns(KJFK);
const between = (from: string, to: string) => TURNS.filter((t) => t.turn.from === from && t.turn.to === to);

describe('the KJFK junction audit: turns', () => {
  it('W to C6 and C6 to W through their unnamed connector are refused, naming C (playtest A)', () => {
    for (const [from, to] of [['W', 'C6'], ['C6', 'W']] as const) {
      const real = between(from, to).filter((t) => t.class !== 'not-real');
      expect(real.length, `${from} to ${to}`).toBeGreaterThan(0);
      for (const t of real) {
        expect(t.class).toBe('refused');
        expect(t.worst?.answer).toBe(`unable: taxiways ${from} and ${to} don't meet: C joins them (via ${from} C ${to})`);
      }
    }
  });

  it('B to G at B/G, coming down B from the north-east: works from the junction, refused from further back, where a fillet takes the turn first (2.13)', () => {
    const [junction, fromNorthEast] = ['n45377378', 'w5786355-n4058789613-n45377378'];
    const turns = between('B', 'G').filter((t) => t.turn.node === junction && t.turn.arrivedVia === fromNorthEast && t.turn.via.length === 0);
    expect(turns).toHaveLength(2); // either way along G
    for (const t of turns) {
      expect(t.asks.filter((a) => a.backM === 0).map((a) => a.class)).not.toContain('refused');
      expect(t.asks.filter((a) => a.backM > 0).map((a) => a.class)).toContain('refused');
      expect(t.class).toBe('refused');
    }
  });

  it("B to G at B/G round the unnamed run doubles back (173°), so it isn't a real turn", () => {
    const hairpins = between('B', 'G').filter((t) => t.turn.node === 'n45377378' && t.turn.via.length === 3);
    expect(hairpins.length).toBeGreaterThan(0);
    for (const t of hairpins) {
      expect(Math.max(...t.turn.bends.map(Math.abs))).toBeGreaterThan(170);
      expect(t.class).toBe('not-real');
    }
  });
});

describe('the KJFK junction audit: nothing left out', () => {
  it('every turn has a class and its own key; every failure has a command and an answer, with no ids or marker names in them', () => {
    const counts = Object.fromEntries([...TURN_CLASSES, 'not-real'].map((c) => [c, TURNS.filter((t) => t.class === c).length]));
    console.info(`KJFK turns: ${TURNS.length}, ${JSON.stringify(counts)}`);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(TURNS.length);
    expect(new Set(TURNS.map((t) => t.key)).size).toBe(TURNS.length);
    const bad: string[] = [];
    for (const t of TURNS) {
      if (t.class === 'plain' || t.class === 'not-real') continue;
      const { command, answer } = t.worst ?? { command: '', answer: '' };
      if (!/^taxi .*via /.test(command) || answer === '' || /ZZ9|audit-marker|\b[nwhx]\d{5,}/.test(`${command} ${answer}`)) bad.push(`${t.key}: "${command}" → "${answer}"`);
    }
    expect(bad).toEqual([]);
  });
});

describe('the KJFK junction audit: taxiways joined by a third', () => {
  it('"via B Z" is refused naming F, the one that joins them (P.6: no bridging, Q 2026-11-23)', () => {
    expect(joinedBy(KJFK, 'B', 'Z')).toEqual({
      from: 'B',
      to: 'Z',
      by: 'F',
      answer: "taxiways B and Z don't meet: F joins them (via B F Z)",
    });
  });
});

describe('the KJFK junction audit: trips', () => {
  it.each([['31s', 5], ['4s', 6]] as const)(
    "%s: every entrance to every departure line in use, every exit to every terminal entrance; only Z's line across 31L can't be reached",
    (configuration, lines) => {
      const { trips, skipped } = auditTrips(AIRPORT, configuration);
      const departures = trips.filter((t) => t.kind === 'departure');
      const arrivals = trips.filter((t) => t.kind === 'arrival');
      const entrances = new Set(AIRPORT.rampHandoffs.map((h) => h.name));
      console.info(`KJFK ${configuration} trips: ${departures.length} departures, ${arrivals.length} arrivals; ${trips.filter((t) => t.class !== 'plain').length} failing`);
      expect(skipped).toEqual([]);
      expect(new Set(departures.map((t) => t.to)).size).toBe(lines);
      expect(new Set(departures.map((t) => t.from.split(' ')[1]))).toEqual(entrances);
      expect(new Set(arrivals.map((t) => t.to.split(' ')[1]))).toEqual(entrances);
      const unreached = trips.filter((t) => t.class === 'no-route' || t.class === 'elsewhere');
      expect(new Set(unreached.map((t) => t.to))).toEqual(new Set(['line31L-Z']));
      expect(unreached).toHaveLength(departures.length / lines);
    },
    60_000,
  );
});

describe("the KJFK junction audit: Q's verdicts (1.2)", () => {
  const trips = () => AIRPORT.configurations.flatMap((c) => auditTrips(AIRPORT, c.id).trips);

  it('every failing turn and trip, in every configuration, is accepted or marked to fix, fails as it did then, and still fails', () => {
    expect(checkVerdicts(TURNS, trips(), KJFK_ROUTE_VERDICTS)).toEqual({ unsorted: [], changed: [], stale: [] });
  }, 60_000);

  it('a failure with no verdict is caught, accepted (#1) or to fix (#14) alike; so is one that fails another way, and one that works now', () => {
    const without = KJFK_ROUTE_VERDICTS.map((g) => ({ ...g, turns: g.turns.filter((t) => t.number !== 1 && t.number !== 14), trips: [] }));
    const { unsorted, changed, stale } = checkVerdicts(TURNS, [], without);
    expect(unsorted.map((u) => u.split('|')[0]).sort()).toEqual(['A>B', 'B>G']);
    expect(changed).toEqual([]);
    expect(stale).toEqual([]);

    const bToG = KJFK_ROUTE_VERDICTS.flatMap((g) => g.turns).find((t) => t.number === 14);
    const [key = ''] = Object.keys(bToG?.keys ?? {});
    const as = (c: 'plain' | 'long') => TURNS.map((t) => (t.key === key ? { ...t, class: c } : t));
    const noTrips = KJFK_ROUTE_VERDICTS.map((g) => ({ ...g, trips: [] }));
    expect(checkVerdicts(as('long'), [], noTrips).changed).toEqual([expect.stringMatching(/^#14 was refused, now B>G.*\(long\)/)]);
    expect(checkVerdicts(as('plain'), [], noTrips).stale).toEqual([expect.stringMatching(/^#14 B to G/)]);
  });
});
