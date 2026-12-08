// The traffic's destinations and release shares (traffic.ts, PLAN 3B.1): every departure flies to
// one of its airline's DESTINATIONS, a city the voice can say (for ground stops, 3B.5).

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { isKnownCity } from '../../voice/spoken.ts';
import { DESTINATIONS, FLEETS, RELEASE_LATE_S, RELEASE_SHARE, trafficFor } from './traffic.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);
const RATES = { arrivalsPerHourPerRunway: 6, departuresPerHourPerTerminal: 3 };
const ANY = () => true;

describe("the traffic's destinations", () => {
  it("are one of the airline's, a city the voice knows, for every stream flight and turnaround; every FLEETS airline has some, and they vary (KJFK, 500 of each stream's)", () => {
    expect(Object.keys(DESTINATIONS).sort()).toEqual(Object.keys(FLEETS).sort());
    for (const [airline, codes] of Object.entries(DESTINATIONS)) {
      expect(codes.length, airline).toBeGreaterThan(0);
      for (const code of codes) expect(isKnownCity(code), `${airline} ${code}`).toBe(true);
    }
    const { departures, turnaroundDestination } = trafficFor(KJFK, 1, RATES, ANY);
    const seen = new Map<string, Set<string>>();
    for (const stream of departures) {
      for (let n = 0; n < 500; n++) {
        const f = stream.flight(n);
        if (!f.airline || !f.destination) throw new Error(`${f.callsign}: no airline or destination`);
        expect(DESTINATIONS[f.airline], f.callsign).toContain(f.destination);
        seen.set(f.airline, (seen.get(f.airline) ?? new Set()).add(f.destination));
      }
    }
    // DAL flies 14 places from here; 500 flights from T4 should find more than one.
    expect(seen.get('DAL')?.size ?? 0).toBeGreaterThan(5);
    for (let n = 0; n < 200; n++) expect(DESTINATIONS.JBU).toContain(turnaroundDestination(n, { callsign: 'JBU1', airline: 'JBU' }));
  });

  it('release shares rise with the level, within 0–1; the late offsets are 0–15 min', () => {
    const shares = [RELEASE_SHARE.light, RELEASE_SHARE.moderate, RELEASE_SHARE.busy, RELEASE_SHARE.peak];
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    for (const s of shares) expect(s >= 0 && s <= 1).toBe(true);
    expect(RELEASE_LATE_S).toEqual([0, 900]);
  });
});
