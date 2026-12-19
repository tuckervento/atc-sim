import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withConfiguration } from '../airport/graph.ts';
import { staticPrompt, terseStaticPrompt } from '../voice/prompt.ts';
import { requestsHash } from '../voice/requests.ts';
import { sttHints } from '../voice/vocab.ts';
import { loadAirportsFrom, requestLimitsFor } from './airports.ts';

const DIR = join(import.meta.dirname, '..', '..', 'data', 'airports');

describe('the hosted server’s airports', () => {
  const airports = loadAirportsFrom(DIR);
  const kjfk = airports.find((a) => a.id === 'KJFK');
  if (kjfk === undefined) throw new Error('no KJFK');

  it('loads KJFK and KLGA but not TEST', () => {
    expect(airports.map((a) => a.id)).toEqual(['KJFK', 'KLGA']);
    // With its overrides, as the page loads it.
    expect(kjfk.configurations.map((c) => c.id)).toEqual(['31s', '4s', '22L-22R', '22s', '13s', '13L-22L', '4s-4L', '4s-31L']);
  });

  it("allows KJFK's terse prompt but not its JSON prompt", () => {
    const { prompts } = requestLimitsFor(airports);
    expect(prompts.has(terseStaticPrompt(kjfk))).toBe(true);
    expect(prompts.has(staticPrompt(kjfk))).toBe(false);
    expect(prompts.size).toBe(2);
  });

  it("allows KJFK's hint list", () => {
    const { hintLists } = requestLimitsFor(airports);
    expect(hintLists.has(JSON.stringify(sttHints(kjfk)))).toBe(true);
    expect(hintLists.has('[]')).toBe(false);
  });

  it("gives each airport's requests a hash, which a renamed taxiway changes for that airport alone (review-fixes 2.5)", () => {
    const { hashes } = requestLimitsFor(airports);
    expect(Object.keys(hashes)).toEqual(['KJFK', 'KLGA']);
    const renamed = { ...kjfk, edges: kjfk.edges.map((e) => (e.kind === 'taxiway' && e.name === 'KE' ? { ...e, name: 'KX' } : e)) };
    const other = requestLimitsFor(airports.map((a) => (a === kjfk ? renamed : a))).hashes;
    expect(other.KJFK).not.toBe(hashes.KJFK);
    expect(other.KLGA).toBe(hashes.KLGA);
  });

  it("the page's hash is the server's, whatever runway configuration the player picked", () => {
    const { hashes } = requestLimitsFor(airports);
    for (const a of airports) {
      for (const { id } of a.configurations) expect(requestsHash(withConfiguration(a, id)), `${a.id} ${id}`).toBe(hashes[a.id]);
    }
  });

  it('leaves at least 4000 characters of context', () => {
    // At peak, with every flight's last line as long as they come, KJFK's is about 3700.
    const { maxContextChars } = requestLimitsFor(airports);
    expect(maxContextChars).toBeGreaterThanOrEqual(4000);
    expect(maxContextChars).toBe(24_000 - terseStaticPrompt(kjfk).length);
  });

  it('allows the same requests whatever the runway configuration', () => {
    // The page builds its requests with the player's configuration; the server has only the airport's default.
    const limits = requestLimitsFor(airports);
    for (const a of airports) {
      for (const { id } of a.configurations) {
        const played = withConfiguration(a, id);
        expect(limits.prompts.has(terseStaticPrompt(played)), `${a.id} ${id}`).toBe(true);
        expect(limits.hintLists.has(JSON.stringify(sttHints(played))), `${a.id} ${id}`).toBe(true);
      }
    }
  });
});
