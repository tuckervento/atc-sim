import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import klgaBase from '../../../data/airports/KLGA.json' with { type: 'json' };
import klgaOverrides from '../../../data/airports/KLGA.overrides.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { TURNAROUND_DEPART_SHARE } from '../../sim/ramp.ts';
import { createSim, type ArrivalStream, type DepartureStream } from '../../sim/sim.ts';
import { soakTraffic } from '../soak/traffic.ts';
import { FLEETS, levelRates, levelTraffic, levelTurnaround, peakTrafficOf, TRAFFIC_LEVELS, trafficFor } from './traffic.ts';

const TEST = loadAirport(testAirport);
const KJFK = loadAirport(kjfkBase, kjfkOverrides);
const RATES = { arrivalsPerHourPerRunway: 6, departuresPerHourPerTerminal: 3 };
/** Every type can depart from every terminal. */
const ANY = () => true;

describe('trafficFor', () => {
  it("streams arrivals to every runway end that lands in the default configuration, at the rate (KJFK's 31s: 31L and 31R)", () => {
    expect(trafficFor(KJFK, 1, RATES, ANY).arrivals.map((s) => [s.runwayEnd, s.perHour])).toEqual([
      ['31L', 6],
      ['31R', 6],
    ]);
    expect(trafficFor(TEST, 1, RATES, ANY).arrivals.map((s) => s.runwayEnd)).toEqual(['27', '36']);
  });

  it("streams departures from every terminal, at the rate, each flown by one of the terminal's airlines in a type of its fleet", () => {
    const { departures } = trafficFor(KJFK, 1, RATES, ANY);
    expect(departures.map((s) => [s.flight(0).terminal, s.perHour])).toEqual(KJFK.terminals.map((t) => [t.id, 3]));
    for (const [i, stream] of departures.entries()) {
      const terminal = KJFK.terminals[i];
      for (let n = 0; n < 40; n++) {
        const flight = stream.flight(n);
        expect(flight.terminal).toBe(terminal?.id);
        const airline = flight.airline ?? '';
        expect(terminal?.airlines).toContain(airline);
        expect(FLEETS[airline]).toContain(flight.type);
        expect(flight.callsign).toMatch(new RegExp(`^${airline}[1-9][0-9]{0,3}$`));
      }
    }
  });

  it("gives each arrival a terminal, one of that terminal's airlines and a type of its fleet, across all the terminals", () => {
    const terminalsSeen = new Set<string>();
    for (const stream of trafficFor(KJFK, 1, RATES, ANY).arrivals) {
      for (let n = 0; n < 60; n++) {
        const flight = stream.flight(n);
        const terminal = KJFK.terminals.find((t) => t.id === flight.terminal);
        const airline = flight.airline ?? '';
        expect(terminal?.airlines).toContain(airline);
        expect(FLEETS[airline]).toContain(flight.type);
        expect(flight.callsign).toMatch(new RegExp(`^${airline}[1-9][0-9]{0,3}$`));
        terminalsSeen.add(terminal?.id ?? '');
      }
    }
    expect([...terminalsSeen].sort()).toEqual(KJFK.terminals.map((t) => t.id).sort());
  });

  it('never gives two flights of a session the same callsign, across all its streams', () => {
    const { arrivals, departures } = trafficFor(KJFK, 1, RATES, ANY);
    const flights = [...arrivals, ...departures].flatMap((s) => Array.from({ length: 1000 }, (_, n) => s.flight(n).callsign));
    expect(flights.length).toBe(7000);
    expect(new Set(flights).size).toBe(7000);
  });

  it('only flies a type from a terminal it can depart from (a stream retries a flight until a gate takes it)', () => {
    // Today's KJFK ramp, say: no widebody can push back at T8, and nothing at T7.
    const canDepart = (terminal: string, type: string) => terminal !== 'T7' && !(terminal === 'T8' && ['B789', 'B77W', 'A359', 'A333'].includes(type));
    const { arrivals, departures, skipped } = trafficFor(KJFK, 1, RATES, canDepart);
    expect(departures.map((s) => s.flight(0).terminal)).toEqual(['T1', 'T4', 'T5', 'T8']);
    const flights = [...arrivals, ...departures].flatMap((s) => Array.from({ length: 200 }, (_, n) => s.flight(n)));
    for (const f of flights) expect(canDepart(f.terminal ?? '', f.type)).toBe(true);
    expect(flights.some((f) => f.terminal === 'T8')).toBe(true);
    expect(skipped).toEqual([{ terminal: 'T7', reason: 'none of its airlines’ types can push back from a gate there' }]);
  });

  it("skips a terminal none of whose airlines has a fleet, saying so", () => {
    const airport = { ...TEST, terminals: TEST.terminals.map((t) => (t.id === 'T2' ? { ...t, airlines: ['XYZ'] } : t)) };
    const { departures, skipped } = trafficFor(airport, 1, RATES, ANY);
    expect(departures.map((s) => s.flight(0).terminal)).toEqual(['T1']);
    expect(skipped).toEqual([{ terminal: 'T2', reason: 'no airline of its (XYZ) has a fleet in FLEETS' }]);
  });

  it('starts every stream within the first three minutes, no two at the same moment, so play starts soon but not all at once', () => {
    const { arrivals, departures } = trafficFor(KJFK, 1, RATES, ANY);
    const starts = [...arrivals, ...departures].map((s) => s.firstAtS ?? 0);
    expect(starts.every((s) => s > 0 && s <= 180)).toBe(true);
    expect(new Set(starts).size).toBe(starts.length);
  });

  it('is deterministic from the seed: the same seed gives the same flights, another seed others', () => {
    const flights = (seed: number) => {
      const { arrivals, departures } = trafficFor(KJFK, seed, RATES, ANY);
      return [...arrivals, ...departures].flatMap((s) => Array.from({ length: 20 }, (_, n) => s.flight(n)));
    };
    expect(flights(1)).toEqual(flights(1));
    const [one, two] = [flights(1), flights(2)];
    expect(one.filter((f, i) => f.callsign !== two[i]?.callsign).length).toBeGreaterThan(130);
    expect(one.filter((f, i) => f.type !== two[i]?.type).length).toBeGreaterThan(20);
  });
});

describe('traffic levels (3A.3): a fraction of the configuration\'s peak, from the airport data', () => {
  const sim0 = createSim(indexAirport(KJFK), { seed: 1 });
  const sum = (xs: readonly { perHour: number }[]) => xs.reduce((n, s) => n + s.perHour, 0);

  it('light, moderate, busy and peak are ¼, ½, ¾ and all of it (Q, 2026-12-06)', () => {
    expect(TRAFFIC_LEVELS).toEqual({ light: 0.25, moderate: 0.5, busy: 0.75, peak: 1 });
    expect(levelRates({ arrivalsPerHour: { '31L': 15, '31R': 25 }, departuresPerHour: 41 }, 'moderate')).toEqual({ arrivalsPerHour: { '31L': 7.5, '31R': 12.5 }, departuresPerHour: 20.5 });
  });

  it("reads the default configuration's peak from the data: KJFK's 31s and TEST's west have one, KLGA none", () => {
    expect(peakTrafficOf(KJFK)).toEqual({ arrivalsPerHour: { '31L': 15, '31R': 25 }, departuresPerHour: 41 });
    expect(peakTrafficOf(TEST)).toEqual({ arrivalsPerHour: { '27': 8, '36': 8 }, departuresPerHour: 24 });
    expect(peakTrafficOf(loadAirport(klgaBase, klgaOverrides))).toBeNull();
  });

  /** Of `arrivalsPerHour`, those that turn around into departures: 80% of narrowbodies, two-thirds of widebodies (3A.18). */
  const turned = (t: ReturnType<typeof levelTraffic>, arrivalsPerHour: number) =>
    t.terminals.reduce((acc, x) => acc + x.share * (x.wideShare * (2 / 3) + (1 - x.wideShare) * 0.8), 0) * arrivalsPerHour;

  it('at peak: arrivals 15 and 25 an hour, and departure streams make up the rest of 41, by the same shares as the soak', () => {
    const peak = peakTrafficOf(KJFK);
    if (!peak) throw new Error('no peak');
    const t = levelTraffic(KJFK, 1, peak, sim0, levelTurnaround('peak'));
    expect(t.arrivals.map((s) => [s.runwayEnd, s.perHour])).toEqual([['31L', 15], ['31R', 25]]);
    expect(sum(t.departures)).toBeCloseTo(41 - turned(t, 40), 9);
    expect(t.terminals.map((x) => x.share)).toEqual(soakTraffic(KJFK, 1, peak, sim0).terminals.map((x) => x.share));
  });

  it('at moderate: half the arrivals, and the streams make up the rest of 20.5 departures', () => {
    const peak = peakTrafficOf(KJFK);
    if (!peak) throw new Error('no peak');
    const t = levelTraffic(KJFK, 1, levelRates(peak, 'moderate'), sim0, levelTurnaround('moderate'));
    expect(t.arrivals.map((s) => s.perHour)).toEqual([7.5, 12.5]);
    expect(sum(t.departures)).toBeCloseTo(20.5 - turned(t, 20), 9);
  });

  it('with no turnarounds (the soak) the streams carry all the departures, and the flights are the soak\'s', () => {
    const peak = peakTrafficOf(KJFK);
    if (!peak) throw new Error('no peak');
    const t = levelTraffic(KJFK, 1, peak, sim0, { departShare: 0, widebodyDepartShare: 0, shape: 'short' });
    const soak = soakTraffic(KJFK, 1, peak, sim0);
    expect(sum(t.departures)).toBeCloseTo(41, 9);
    const flights = (x: { arrivals: readonly ArrivalStream[]; departures: readonly DepartureStream[] }) => [...x.arrivals, ...x.departures].flatMap((s) => Array.from({ length: 50 }, (_, n) => s.flight(n)));
    expect(flights(t)).toEqual(flights(soak));
  });
});
