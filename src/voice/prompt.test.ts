import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testBase from '../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import type { Airport } from '../airport/types.ts';
import { AIRLINES } from './callsigns.ts';
import { staticPrompt, terseStaticPrompt } from './prompt.ts';

const AIRPORTS: Record<string, () => Airport> = {
  KJFK: () => loadAirport(kjfkBase, kjfkOverrides),
  TEST: () => loadAirport(testBase),
};

describe.each(Object.keys(AIRPORTS))('staticPrompt at %s', (id) => {
  const load = AIRPORTS[id] as () => Airport;
  const airport = load();
  const prompt = staticPrompt(airport);

  it('is byte-identical across calls, and from a freshly loaded copy of the airport', () => {
    expect(staticPrompt(airport)).toBe(prompt);
    expect(staticPrompt(load())).toBe(prompt);
  });

  it("names the airport from its data, and lists every runway end, terminal and airline's radio name", () => {
    expect(prompt).toContain(`ground controller at ${airport.name}, "Ground"`);
    for (const end of airport.runways.flatMap((r) => r.ends)) expect(prompt).toContain(`${end.designator} (`);
    for (const t of airport.terminals) expect(prompt).toContain(`${t.id} (`);
    for (const [icao, a] of Object.entries(AIRLINES)) expect(prompt).toContain(`${a.radio} = ${icao} (${a.name})`);
  });
});

describe('staticPrompt names', () => {
  it("says IDs as the controller does, word names as words, and gives each named place its ID", () => {
    const prompt = staticPrompt(AIRPORTS.KJFK?.() as Airport);
    expect(prompt).toContain('KE (Kilo Echo)');
    expect(prompt).toContain('A10 (Alpha one zero)');
    expect(prompt).toContain('31L (three one left)');
    expect(prompt).toContain('T4 (Terminal four)');
    expect(prompt).toContain('HEAVY (Heavy)');
    expect(prompt).toContain('KILO (Kilo pad, Kilo, K pad)');
    expect(prompt).toContain('SOUTH (South Hardstand');
    expect(prompt).toContain('DAL (Delta hangar)');
    expect(prompt).toContain('Speedbird = BAW (British Airways)');
  });

  it('leaves out the kinds of place an airport lacks', () => {
    const test = AIRPORTS.TEST?.() as Airport;
    const full = staticPrompt(test);
    expect(full).toContain('Holding pads: PADNORTH (North pad), PADWEST (West pad).');
    expect(full).toContain('Hangars (by the airline that owns it): DAL (Delta hangar).');
    expect(full).toContain('7 (seven)');
    const bare = staticPrompt({ ...test, holdingAreas: [], hangars: [], edges: test.edges.filter((e) => e.kind !== 'rampLane') });
    for (const gone of ['Holding pads', 'Penalty boxes', 'Hardstands', 'Hangars', 'Ramp lanes']) expect(bare).not.toContain(gone);
  });
});

describe.each(Object.keys(AIRPORTS))('terseStaticPrompt at %s (2.10)', (id) => {
  const load = AIRPORTS[id] as () => Airport;
  const airport = load();
  const prompt = terseStaticPrompt(airport);

  it('is byte-identical across calls, and from a freshly loaded copy of the airport', () => {
    expect(terseStaticPrompt(airport)).toBe(prompt);
    expect(terseStaticPrompt(load())).toBe(prompt);
  });

  it("asks for the terse syntax, ends with the spike's checklist, and has the same names section as the JSON prompt", () => {
    expect(prompt).toContain("in the game's terse command syntax");
    expect(prompt).toContain('## Before you answer, check the syntax');
    expect(prompt.trimEnd().endsWith('The answer is one line that starts with the callsign (or "?" for an unknown station).')).toBe(true);
    const names = staticPrompt(airport).slice(staticPrompt(airport).indexOf("## The airport's names"));
    expect(prompt).toContain(names);
    expect(prompt).not.toContain('{"type": "transmission"');
  });

  it('keeps a taxiway named just before "left on" / "right on" in the route (2.15), with an invented example', () => {
    expect(prompt).toContain('a taxiway named just before "left on" or "right on" is its own route item, even with no pause or comma between them: "via Sierra left on Mike, Quebec" is via S L:M Q.');
  });

  it('has every destination the terse grammar has, hardstand and hangar included', () => {
    for (const word of ['ramp T4', 'pad', 'penalty', 'hardstand', 'hangar']) expect(prompt).toContain(word);
  });

  it('answers a bare "?" for a transmission that names no flight (P.10), and keeps "? say-again" for an unknown station', () => {
    expect(prompt).toContain('If the transmission names no flight at all (no callsign, only instructions), the whole answer is a single "?" with nothing after it. Never guess a flight from the flights on frequency.');
    expect(prompt).toContain('the whole answer is: ? say-again');
    expect(prompt).toContain('A transmission that names no flight is answered with "?" alone.');
  });
});
