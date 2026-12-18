import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { withConfiguration } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { atisOf, nextLetter } from '../../sim/atis.ts';
import { atisReadout } from './atis.ts';
import { createSession } from './session.ts';

describe('the ATIS readout (3C.1)', () => {
  it("names the airport, the letter and the configuration's runways, in the order the PRD lists (time, wind, visibility, sky, temperature, altimeter, runways, NOTAMs)", () => {
    const s = createSession(loadAirport(kjfkBase, kjfkOverrides), { seed: 4, errors: 'low' });
    const r = atisReadout(s);
    const letter = atisOf(s.sim).letter;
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
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(29|30|31|32|33|34)0° at \d+ knots/);
      }
    }
    expect(r.closing).toBe(`Advise on initial contact you have information ${letter}.`);
  });

  it('names 22L-22R\'s runways, with a wind that suits 22: from 200–250 (runway-configs 3.1)', () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22L-22R'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 22L, departing 22R');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(20|21|22|23|24|25)0° at \d+ knots/);
      }
    }
  });

  it("names the 13s' runways, with a wind that suits 13: from 110–160 (runway-configs 3.3)", () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '13s'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 13L, departing 13R');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(11|12|13|14|15|16)0° at \d+ knots/);
      }
    }
  });

  it("names 13L-22L's runways, with a wind between 13 and 22 (175°): from 160–210, a headwind on both (runway-configs 3.4, Q)", () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '13L-22L'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 13L and 22L, departing 13R');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(16|17|18|19|20|21)0° at \d+ knots/);
      }
    }
  });

  it("names 4s-4L's runways, with a wind that suits 4: from 20–70 (runway-configs 3.5)", () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-4L'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 4R and 4L, departing 4L');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^0(2|3|4|5|6|7)0° at \d+ knots/);
      }
    }
  });

  it("names 4s-31L's runways, with a wind that suits 4: from 20–70 (runway-configs 3.6)", () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-31L'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 4R and 4L, departing 4L and 31L');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^0(2|3|4|5|6|7)0° at \d+ knots/);
      }
    }
  });

  it("gives TEST's west, landing 27 and 36, a wind between them (315°): from 300–350 (runway-configs 3.4)", () => {
    const s = createSession(loadAirport(testAirport), { seed: 4, errors: 'low' });
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(30|31|32|33|34|35)0° at \d+ knots/);
      }
    }
  });

  it("names the 22s' runways, with a wind that suits 22: from 200–250 (runway-configs 3.2)", () => {
    const s = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22s'), { seed: 4, errors: 'low' });
    expect(atisReadout(s).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 22L and 22R, departing 22R and 31L');
    for (let seed = 1; seed <= 40; seed++) {
      for (const letter of ['A', 'K', 'Z']) {
        atisOf(s.sim).letter = letter;
        expect(atisReadout({ ...s, seed }).lines[1]?.value, `seed ${seed} ${letter}`).toMatch(/^(20|21|22|23|24|25)0° at \d+ knots/);
      }
    }
  });

  it("is the same for the same session, changes with the letter and its time, and a TEST session's runways are its own", () => {
    const a = createSession(loadAirport(testAirport), { seed: 9, errors: 'low' });
    const b = createSession(loadAirport(testAirport), { seed: 9, errors: 'low' });
    expect(atisReadout(a)).toEqual(atisReadout(b));
    expect(atisReadout(a).lines.find((l) => l.label === 'Runways in use')?.value).toBe('Landing 27 and 36, departing 27');
    // The sim's letter changing is sim/atis.test.ts's; here the readout follows the state.
    Object.assign(atisOf(a.sim), { letter: nextLetter(atisOf(a.sim).letter), sinceTick: 47 * 600 });
    const later = atisReadout(a);
    expect(later.letter).not.toBe(atisReadout(b).letter);
    expect(later.lines[0]?.value).toBe('14:47');
  });
});
