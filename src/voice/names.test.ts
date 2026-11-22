import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import { radioNames } from './names.ts';

const names = radioNames(loadAirport(kjfkBase, kjfkOverrides));

describe('radioNames on KJFK', () => {
  it("names a hold line's runways as tower does, and the taxiway it's on", () => {
    // 13R/31L: the 31s use its 31L end. 4L/22R: no end in use, so its first.
    expect(names.holdLine('h45352539')).toEqual({ runways: ['31L'], taxiway: 'K' });
    expect(names.holdLine('h45355718')).toEqual({ runways: ['4L'], taxiway: 'F' });
    expect(() => names.holdLine('h0')).toThrow('no hold line h0 at KJFK');
  });

  it('names a runway by id as tower does: the end in use, else its first end', () => {
    expect(names.runway('13R/31L')).toBe('31L');
    expect(names.runway('13L/31R')).toBe('31R');
    expect(names.runway('4L/22R')).toBe('4L');
    expect(() => names.runway('9/27')).toThrow('no runway 9/27 at KJFK');
  });

  it('names ramp entrances and terminals', () => {
    expect(names.entrance('rhKG')).toBe('KG');
    expect(names.terminal('T4')).toBe('Terminal 4');
    expect(() => names.entrance('rhXX')).toThrow('no ramp entrance rhXX at KJFK');
    expect(() => names.terminal('T9')).toThrow('no terminal T9 at KJFK');
  });

  it('gives a named destination its display name, matched as the sim matches it', () => {
    expect(names.destination({ kind: 'pad', name: 'KILO' })).toBe('Kilo pad');
    expect(names.destination({ kind: 'pad', name: 'K PAD' })).toBe('Kilo pad');
    expect(names.destination({ kind: 'penalty-box', name: 'QUEBEC' })).toBe('Penalty box');
    expect(names.destination({ kind: 'hardstand', name: 'SOUTH' })).toBe('South Hardstand');
    expect(names.destination({ kind: 'hangar', name: 'DAL' })).toBe('Delta hangar');
    expect(names.destination({ kind: 'hangar', name: 'HGSIA' })).toBe('Singapore hangar');
    expect(names.destination({ kind: 'ramp', name: 'T4' })).toBe('Terminal 4');
  });

  it('gives null for an unnamed one, and throws for a name the airport lacks', () => {
    expect(names.destination({ kind: 'hardstand', name: null })).toBeNull();
    expect(names.destination({ kind: 'hangar', name: null })).toBeNull();
    expect(() => names.destination({ kind: 'pad', name: 'ZZ' })).toThrow('no pad "ZZ" at KJFK');
    expect(() => names.destination({ kind: 'hangar', name: 'XYZ' })).toThrow('no hangar "XYZ" at KJFK');
    expect(() => names.destination({ kind: 'ramp', name: 'T9' })).toThrow('no terminal "T9" at KJFK');
  });
});
