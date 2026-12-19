// The setup screen's choices (3A.4): pure. The screen itself (showSetup) is DOM, checked in the browser.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { setupChoices } from './setup.ts';

describe('setupChoices', () => {
  it("KJFK: its configurations, the 31s first, with each level's arrivals and departures an hour from the data; the error rates", () => {
    const airport = loadAirport(kjfkBase, kjfkOverrides);
    const c = setupChoices(airport);
    expect(c.configurations.map((x) => [x.id, x.name])).toEqual([
      ['31s', 'Land 31L and 31R, depart 31L and 31R'],
      ['4s', 'Land 4R, depart 4L and 31L'],
      ['22L-22R', 'Land 22L, depart 22R'],
      ['22s', 'Land 22L and 22R, depart 22R and 31L'],
      ['13s', 'Land 13L, depart 13R'],
      ['13L-22L', 'Land 13L and 22L, depart 13R'],
      ['4s-4L', 'Land 4R and 4L, depart 4L'],
      ['4s-31L', 'Land 4R and 4L, depart 4L and 31L'],
    ]);
    expect(c.configurations[0]?.levels).toEqual([
      { level: 'light', arrivalsPerHour: 10, departuresPerHour: 10.25 },
      { level: 'moderate', arrivalsPerHour: 20, departuresPerHour: 20.5 },
      { level: 'busy', arrivalsPerHour: 30, departuresPerHour: 30.75 },
      { level: 'peak', arrivalsPerHour: 40, departuresPerHour: 41 },
    ]);
    // The 4s (3A.14): its peak level is its data's peak traffic.
    const peak4s = airport.configurations.find((x) => x.id === '4s')?.peakTraffic;
    expect(c.configurations[1]?.levels?.at(-1)).toEqual({ level: 'peak', arrivalsPerHour: peak4s?.arrivalsPerHour['4R'], departuresPerHour: peak4s?.departuresPerHour });
    expect(c.errors).toEqual(['off', 'low', 'medium', 'high']);
  });

  it("KJFK (runway-configs 3.7): all eight grouped by the wind their landing runways suit, the 31s first, each with its data's traffic", () => {
    const airport = loadAirport(kjfkBase, kjfkOverrides);
    const groups = setupChoices(airport).windGroups;
    expect(groups.map((g) => [g.windFrom, g.configurations.map((x) => x.id)])).toEqual([
      ['NW', ['31s']],
      ['NE', ['4s', '4s-4L', '4s-31L']],
      ['SW', ['22L-22R', '22s']],
      ['SE', ['13s']],
      ['S', ['13L-22L']],
    ]);
    for (const choice of groups.flatMap((g) => g.configurations)) {
      const peak = airport.configurations.find((x) => x.id === choice.id)?.peakTraffic;
      if (peak === undefined) throw new Error(`${choice.id}: no peak traffic in the data`);
      const arrivals = Object.values(peak.arrivalsPerHour).reduce((a, b) => a + b, 0);
      expect([choice.id, choice.levels?.map((l) => l.level), choice.levels?.at(-1)]).toEqual([
        choice.id,
        ['light', 'moderate', 'busy', 'peak'],
        { level: 'peak', arrivalsPerHour: arrivals, departuresPerHour: peak.departuresPerHour },
      ]);
    }
  });

  it('TEST: grouped by wind; west (27 and 36) from the north-west, east (lands 18) from the south, west-27 from the west', () => {
    const groups = setupChoices(loadAirport(testAirport)).windGroups;
    expect(groups.map((g) => [g.windFrom, g.configurations.map((x) => x.id)])).toEqual([
      ['NW', ['west']],
      ['S', ['east']],
      ['W', ['west-27']],
    ]);
  });

  it('TEST: west has traffic; east and west-27 have none in their data, so no levels', () => {
    const c = setupChoices(loadAirport(testAirport));
    expect(c.configurations.map((x) => [x.id, x.levels === null])).toEqual([
      ['west', false],
      ['east', true],
      ['west-27', true],
    ]);
  });
});
