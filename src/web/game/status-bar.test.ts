import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, step } from '../../sim/sim.ts';
import { createSession, submit } from './session.ts';
import { countsText, statusBar } from './status-bar.ts';

describe('the status bar (3A.6): clock, configuration, pending tower requests, counts', () => {
  it("a fresh TEST session: 14:00 (the time of day, 3B.1) and 0:00 elapsed, west's runways and roles, no requests, placeholder counts", () => {
    const s = createSession(loadAirport(testAirport), { seed: 1 });
    expect(statusBar(s)).toEqual({
      clock: '14:00',
      elapsed: '0:00',
      config: '27 DEP/ARR · 36 ARR',
      tower: 'TWR: —',
      notice: '',
      counts: 'DEP — ARR — · — · —/h · peak —/h · unauth —',
    });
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

  it('the counts on one line', () => {
    expect(countsText({ departures: 12, arrivals: 15, ratePerHour: 14.2, peak15PerHour: 20, unauthorizedCrossings: 1 })).toBe('DEP 12 ARR 15 · 27 · 14.2/h · peak 20.0/h · unauth 1');
    expect(countsText({ departures: 0, arrivals: 0, ratePerHour: null, peak15PerHour: null, unauthorizedCrossings: 0 })).toBe('DEP 0 ARR 0 · 0 · —/h · peak —/h · unauth 0');
  });
});
