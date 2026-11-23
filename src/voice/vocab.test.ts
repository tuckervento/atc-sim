import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testBase from '../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import type { Airport } from '../airport/types.ts';
import { AIRLINES } from './callsigns.ts';
import { MAX_HINTS, sttHints } from './vocab.ts';

const AIRPORTS: Array<[string, Airport, number]> = [
  // Counts as of 2026-11-22, pinned so a change to the list is seen. +2 each in 2.9: the RPA
  // (Brickyard) and UAL (United) radio names.
  ['KJFK', loadAirport(kjfkBase, kjfkOverrides), 97],
  ['TEST', loadAirport(testBase), 89],
];

describe.each(AIRPORTS)('sttHints at %s', (_, airport, count) => {
  const hints = sttHints(airport);

  it(`has ${count} terms, within ${MAX_HINTS}, no duplicates and no digits`, () => {
    expect(hints).toHaveLength(count);
    expect(new Set(hints.map((h) => h.toLowerCase())).size).toBe(hints.length);
    expect(hints.filter((h) => /\d/.test(h))).toEqual([]);
  });

  it("holds the phonetic alphabet, the runway ends spoken and every airline's radio name", () => {
    for (const w of ['Alpha', 'Juliet', 'X-ray', 'Zulu']) expect(hints).toContain(w);
    expect(hints.filter((h) => /^(one|two|three|four|five|six|seven|eight|niner|zero)\b/.test(h)).length).toBeGreaterThan(0);
    const lower = new Set(hints.map((h) => h.toLowerCase()));
    for (const a of Object.values(AIRLINES)) expect(lower.has(a.radio.toLowerCase()), a.radio).toBe(true);
  });

  it('holds no two-letter taxiway pairs and no hangar names (Q)', () => {
    expect(hints.filter((h) => /^(Alpha|Bravo|Kilo|Papa|Yankee) [A-Z][a-z]+$/.test(h))).toEqual([]);
    for (const h of airport.hangars) expect(hints).not.toContain(h.name);
  });
});

describe('sttHints on KJFK, by name', () => {
  it('says runways, terminals and holding areas as said on the radio', () => {
    const hints = sttHints(AIRPORTS[0]?.[1] as Airport);
    for (const h of ['three one left', 'two two right', 'Terminal four', 'Kilo pad', 'South Hardstand', 'Speedbird', 'Shamrock', 'Ground']) expect(hints).toContain(h);
    expect(hints).not.toContain('Kennedy Ground');
  });

  it('fails loudly over the cap rather than trimming', () => {
    const big = AIRPORTS[0]?.[1] as Airport;
    const terminals = Array.from({ length: 20 }, (_, i) => ({ id: `X${i}`, name: `Concourse ${'ABCDEFGHIJKLMNOPQRST'[i]}`, airlines: [] }));
    expect(() => sttHints({ ...big, terminals: [...big.terminals, ...terminals] })).toThrow(/over 100/);
  });
});
