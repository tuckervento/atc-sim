import { describe, expect, it } from 'vitest';
import { AIRCRAFT_TYPES } from '../sim/aircraft-types.ts';
import { FLEETS } from '../web/game/traffic.ts';
import { AIRLINES, callsignSpoken, WEIGHT_CLASS } from './callsigns.ts';

describe('callsigns', () => {
  it('give every airline the traffic flies a radio name', () => {
    const missing = Object.keys(FLEETS).filter((code) => !AIRLINES[code]?.radio);
    expect(missing).toEqual([]);
  });

  it('give every aircraft type an FAA weight class', () => {
    expect(Object.keys(WEIGHT_CLASS).sort()).toEqual(Object.keys(AIRCRAFT_TYPES).sort());
    // docs/research/wake-turbulence.md, from FAA 7360.1K Appendix A.
    expect(WEIGHT_CLASS.A388).toBe('super');
    for (const t of ['B77W', 'A359', 'A333', 'B789', 'B763'] as const) expect(WEIGHT_CLASS[t], t).toBe('heavy');
    for (const t of ['A320', 'A321', 'B738', 'B739', 'E175'] as const) expect(WEIGHT_CLASS[t], t).toBe('medium');
  });

  it('say the radio name, the flight number in group form, then heavy or super', () => {
    expect(callsignSpoken('DAL4', 'A320')).toBe('Delta four');
    expect(callsignSpoken('JBU1123', 'A320')).toBe('JetBlue eleven twenty-three');
    expect(callsignSpoken('BAW175', 'B77W')).toBe('Speedbird one seventy-five heavy');
    expect(callsignSpoken('EIN104', 'A333')).toBe('Shamrock one oh four heavy');
    expect(callsignSpoken('UAE202', 'A388')).toBe('Emirates two oh two super');
    expect(callsignSpoken('CAL5', 'B738')).toBe('Dynasty five');
  });

  it('spell an N-number phonetically, and refuse an airline it has no name for', () => {
    expect(callsignSpoken('N123AB', 'E175')).toBe('November one two three Alpha Bravo');
    expect(() => callsignSpoken('XYZ12', 'A320')).toThrow('no radio name for airline XYZ (XYZ12): add it to data/airlines.json');
    expect(() => callsignSpoken('DAL', 'A320')).toThrow("can't read 'DAL' as an airline and flight number, or an N-number");
  });
});
