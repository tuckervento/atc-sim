// The setup screen's choices (3A.4): pure. The screen itself (showSetup) is DOM, checked in the browser.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { setupChoices } from './setup.ts';

describe('setupChoices', () => {
  it("KJFK: its one configuration, with each level's arrivals and departures an hour from the data; the error rates", () => {
    const c = setupChoices(loadAirport(kjfkBase, kjfkOverrides));
    expect(c.configurations.map((x) => [x.id, x.name])).toEqual([['31s', 'Land 31L and 31R, depart 31L and 31R']]);
    expect(c.configurations[0]?.levels).toEqual([
      { level: 'light', arrivalsPerHour: 10, departuresPerHour: 10.25 },
      { level: 'moderate', arrivalsPerHour: 20, departuresPerHour: 20.5 },
      { level: 'busy', arrivalsPerHour: 30, departuresPerHour: 30.75 },
      { level: 'peak', arrivalsPerHour: 40, departuresPerHour: 41 },
    ]);
    expect(c.errors).toEqual(['off', 'low', 'medium', 'high']);
  });

  it('TEST: west has traffic; east has none in its data, so no levels', () => {
    const c = setupChoices(loadAirport(testAirport));
    expect(c.configurations.map((x) => [x.id, x.levels === null])).toEqual([
      ['west', false],
      ['east', true],
    ]);
  });
});
