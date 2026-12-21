import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { withConfiguration } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { atisOf } from '../../sim/atis.ts';
import { departureDemand, meterCapacity } from '../../sim/metering.ts';
import { addAircraft, step } from '../../sim/sim.ts';
import { advance, createSession, submit } from './session.ts';
import { countsText, speedCue, speedText, statusBar } from './status-bar.ts';

describe('the Auto speed\'s cue (3A.26)', () => {
  it('says it\'s at 1× and for whom, the longest wait by name; empty when nothing is slowed', () => {
    expect(speedCue([])).toBe('');
    expect(speedCue(['DAL4'])).toBe('1× · DAL4 needs you');
    expect(speedCue(['DAL4', 'JBU12', 'SAS9'])).toBe('1× · DAL4 +2 need you');
  });
});

describe('the speed run, when it isn\'t the speed picked (review-fixes 1.4)', () => {
  it('"8× (1.6×)" while ten 500 ms frames run 8 ticks of the 40 due; nothing on pace, or while paused', () => {
    const s = createSession(loadAirport(testAirport), { seed: 1 });
    s.controls.speed = 8;
    for (let i = 0; i < 60; i++) advance(s, 1 / 60);
    expect(speedText(s)).toBe('');
    for (let i = 0; i < 10; i++) advance(s, 0.5);
    expect(speedText(s)).toBe('8× (1.6×)');
    s.controls.paused = true;
    expect(speedText(s)).toBe('');
  });

  it('only when it is more than a tenth under; to one decimal, and a whole number without it', () => {
    const s = createSession(loadAirport(testAirport), { seed: 1 });
    const at = (rate: number, dropped: number) => {
      s.pace = { rate, frames: [{ dtS: 1, dropped }] };
      return speedText(s);
    };
    expect(at(8, 8)).toBe('');
    expect(at(8, 9)).toBe('8× (7.1×)');
    expect(at(8, 30)).toBe('8× (5×)');
    expect(at(2, 3)).toBe('2× (1.7×)');
  });

  it('with Auto on, who it is at 1× for, as before; both when it can\'t keep even that', () => {
    const s = createSession(withConfiguration(loadAirport(testAirport), 'east'), { seed: 1 });
    s.auto = true;
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    s.controls.speed = 8;
    advance(s, 0.1);
    expect(speedText(s)).toBe('1× · DAL4 needs you');
    s.pace = { rate: 1, frames: [{ dtS: 2, dropped: 10 }] };
    expect(speedText(s)).toBe('1× (0.5×) · DAL4 needs you');
  });
});

describe('the status bar (3A.6): clock, configuration, pending tower requests, counts', () => {
  it("a fresh TEST session: 14:00 (the time of day, 3B.1) and 0:00 elapsed, west's runways and roles, no requests, placeholder counts", () => {
    const s = createSession(loadAirport(testAirport), { seed: 1, errors: 'low' });
    expect(statusBar(s)).toEqual({
      atis: `ATIS ${atisOf(s.sim).letter} ▸`,
      clock: '14:00',
      elapsed: '0:00',
      config: '27 DEP/ARR · 36 ARR',
      tower: 'TWR: —',
      notice: '',
      out: { text: `OUT 0/${meterCapacity(s.sim)}`, holding: false },
      counts: 'DEP — ARR — · — · —/h · peak —/h · unauth —',
    });
  });

  it("no ATIS with pilots' mistakes off (3C.2)", () => {
    expect(statusBar(createSession(loadAirport(testAirport), { seed: 1, errors: 'off' })).atis).toBeNull();
  });

  it("a crossing asked of tower shows until it's approved", () => {
    const s = createSession(loadAirport(testAirport), { seed: 1 });
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
    const asked = submit(s, 'DAL4 request-crossing 36');
    if (!asked.ok) throw new Error(asked.error.message);
    expect(statusBar(s).tower).toBe('TWR: DAL4 36 requested');
  });

  it("the traffic manager's notices (3B.5): a ground stop while it's in force, and a new release time for two minutes", () => {
    const s = createSession(loadAirport(testAirport), { seed: 1, level: 'busy' });
    const tm = s.sim.world.trafficManager;
    if (!tm) throw new Error('no traffic manager at busy');
    tm.nextReleaseTick = null;
    expect(statusBar(s).notice).toBe('');
    // 52 and 67 minutes after the 14:00 start.
    tm.groundStop = { destination: 'ATL', fromTick: 0, untilTick: 52 * 600 };
    tm.newRelease = { callsign: 'DAL4', tick: 0, releaseTick: 67 * 600 };
    expect(statusBar(s).notice).toBe('GROUND STOP ATL until 14:52 · NEW RELEASE DAL4 15:07');
    step(s.sim, 1200);
    expect(statusBar(s).notice).toBe('GROUND STOP ATL until 14:52');
    tm.groundStop = null;
    expect(statusBar(s).notice).toBe('');
  });

  it('the ground stop names the departures it holds (3A.15): those on the ground bound there, at most three, then "+n"; none named when none is on the ground', () => {
    const s = createSession(loadAirport(testAirport), { seed: 1, level: 'busy' });
    const tm = s.sim.world.trafficManager;
    if (!tm) throw new Error('no traffic manager at busy');
    tm.nextReleaseTick = null;
    tm.groundStop = { destination: 'ATL', fromTick: 0, untilTick: 52 * 600 };
    expect(statusBar(s).notice).toBe('GROUND STOP ATL until 14:52');
    const nodes: [string, string][] = [['rb7', 'rb7-l7A'], ['aC', 'aTB-aC'], ['aW', 'aW-aK'], ['aK', 'aW-aK']];
    for (const [i, [node, via]] of nodes.entries()) addAircraft(s.sim, { callsign: `DAL${i + 1}`, type: 'A320', terminal: 'T1', destination: i === 1 ? 'LHR' : 'ATL', at: { kind: 'node', node, arrivedVia: via } });
    expect(statusBar(s).notice).toBe('GROUND STOP ATL until 14:52 (DAL1, DAL3, DAL4)');
    addAircraft(s.sim, { callsign: 'DAL5', type: 'A320', terminal: 'T1', destination: 'ATL', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    expect(statusBar(s).notice).toBe('GROUND STOP ATL until 14:52 (DAL1, DAL3, DAL4 +1)');
  });

  it('"OUT 8/10" (3A.15): the departures out against metering\'s limit; orange (holding) only while ramp holds departures at their gates', () => {
    const s = createSession(loadAirport(testAirport), { seed: 1 });
    const limit = meterCapacity(s.sim);
    expect(statusBar(s).out).toEqual({ text: `OUT 0/${limit}`, holding: false });
    addAircraft(s.sim, { callsign: 'DAL1', type: 'A320', terminal: 'T1', destination: 'ATL', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    expect(departureDemand(s.sim)).toHaveLength(1);
    expect(statusBar(s).out).toEqual({ text: `OUT 1/${limit}`, holding: false });
    s.sim.world.ramp.metering = 'traffic';
    expect(statusBar(s).out).toEqual({ text: `OUT 1/${limit}`, holding: true });
  });

  it('"OUT 0/8": the limit is the one the session was given (playtest-2026-12-20 4), at TEST with one departing runway', () => {
    const out = (outPerEnd?: 8 | 10) => statusBar(createSession(loadAirport(testAirport), { seed: 1, ...(outPerEnd === undefined ? {} : { outPerEnd }) })).out.text;
    expect([out(), out(8), out(10)]).toEqual(['OUT 0/5', 'OUT 0/8', 'OUT 0/10']);
  });

  it('the counts on one line', () => {
    expect(countsText({ departures: 12, arrivals: 15, ratePerHour: 14.2, peak15PerHour: 20, unauthorizedCrossings: 1 })).toBe('DEP 12 ARR 15 · 27 · 14.2/h · peak 20.0/h · unauth 1');
    expect(countsText({ departures: 0, arrivals: 0, ratePerHour: null, peak15PerHour: null, unauthorizedCrossings: 0 })).toBe('DEP 0 ARR 0 · 0 · —/h · peak —/h · unauth 0');
  });
});
