import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { nextLetter } from '../../sim/atis.ts';
import { atisReadout } from './atis.ts';
import { createSession } from './session.ts';

describe('the ATIS readout (3C.1)', () => {
  it("names the airport, the letter and the configuration's runways, in the order the PRD lists (time, wind, visibility, sky, temperature, altimeter, runways, NOTAMs)", () => {
    const s = createSession(loadAirport(kjfkBase, kjfkOverrides), { seed: 4 });
    const r = atisReadout(s);
    const letter = s.sim.world.atis.letter;
    expect(r.letter).toBe(letter);
    expect(r.heading).toBe(`John F. Kennedy International Airport information ${letter}`);
    expect(r.lines.map((l) => l.label)).toEqual(['Time', 'Wind', 'Visibility', 'Sky', 'Temperature', 'Altimeter', 'Runways in use', 'NOTAMs']);
    expect(r.lines[0]?.value).toBe('14:00');
    // KJFK's 31s: both runways take both.
    expect(r.lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 31L and 31R, departing 31L and 31R');
    // A wind that suits runway 31: from 290–340.
    expect(r.lines.find((l) => l.label === 'Wind')?.value).toMatch(/^(29|30|31|32|33|34)0° at \d+ knots/);
    // Over several seeds and letters (the readout reads the session's seed and the letter).
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        s.sim.world.atis.letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(29|30|31|32|33|34)0° at \d+ knots/);
      }
    }
    expect(r.closing).toBe(`Advise on initial contact you have information ${letter}.`);
  });

  it("is the same for the same session, changes with the letter and its time, and a TEST session's runways are its own", () => {
    const a = createSession(loadAirport(testAirport), { seed: 9 });
    const b = createSession(loadAirport(testAirport), { seed: 9 });
    expect(atisReadout(a)).toEqual(atisReadout(b));
    expect(atisReadout(a).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 27 and 36, departing 27');
    // The sim's letter changing is sim/atis.test.ts's; here the readout follows the state.
    Object.assign(a.sim.world.atis, { letter: nextLetter(a.sim.world.atis.letter), sinceTick: 47 * 600 });
    const later = atisReadout(a);
    expect(later.letter).not.toBe(atisReadout(b).letter);
    expect(later.lines[0]?.value).toBe('14:47');
  });
});
