import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, crossingRequests, getAircraft, removeAircraft, TICK_HZ, TICK_S, waitingOf } from '../../sim/sim.ts';
import { advance, createSession, submit, type Session } from './session.ts';
import { stripsOf, type Strip } from './strips.ts';

/**
 * TEST (west: 27 lands and departs, 36 lands). Its west configuration has live traffic, which
 * calls ground as the session runs: the tests look only at the aircraft they add (`mine`).
 */
function session(): Session {
  return createSession(loadAirport(testAirport), { seed: 1 });
}

function send(s: Session, text: string): void {
  const result = submit(s, text);
  if (!result.ok) throw new Error(`"${text}": ${result.error.message}`);
}

/** Runs the session a tick a frame (its drain sees every event) until `done`, failing after `limit` ticks. */
function runUntil(s: Session, done: () => boolean, limit = 20_000): void {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    advance(s, TICK_S);
  }
  throw new Error(`not done within ${limit} ticks`);
}

/** The callsigns in the bay, by group, keeping only `mine` (the session's own traffic aside). */
const callsigns = (s: Session, mine: readonly string[]) => {
  const bay = stripsOf(s);
  const keep = (strips: Strip[]) => strips.map((x) => x.callsign).filter((c) => mine.includes(c));
  return { departures: keep(bay.departures), arrivals: keep(bay.arrivals) };
};

describe('flight strips (3A.6): one per aircraft on ground frequency, Departures and Arrivals', () => {
  it("ground's aircraft only, by role; an arrival gets one when it calls clear of the runway, after those already there", () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    // AAL1 before UAL9 in the sim, so only its call puts it after UAL9.
    addAircraft(s.sim, { callsign: 'AAL1', type: 'A320', terminal: 'T2', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    addAircraft(s.sim, { callsign: 'UAL9', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    // The test scripts T1's gates: the aircraft warm start parked there (3A.10) go first.
    for (const r of s.sim.world.ramp.aircraft.filter((x) => x.phase === 'parked')) removeAircraft(s.sim, r.callsign);
    addAircraft(s.sim, { callsign: 'JBU5', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    const mine = ['DAL4', 'AAL1', 'UAL9', 'JBU5'];
    expect(callsigns(s, mine)).toEqual({ departures: ['DAL4'], arrivals: ['UAL9'] });
    runUntil(s, () => getAircraft(s.sim, 'AAL1').controller === 'ground');
    expect(callsigns(s, mine)).toEqual({ departures: ['DAL4'], arrivals: ['UAL9', 'AAL1'] });
    expect(stripsOf(s).departures[0]).toEqual({ callsign: 'DAL4', type: 'A320', where: '27', route: null, handoff: null, crossing: null, gate: null, flags: [], need: { text: 'needs a taxi', sinceTick: 1 } });
  });

  it('a departure with a release time (3B.1) flags REL and the time of day; one without, none', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    addAircraft(s.sim, { callsign: 'JBU5', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    const dal4 = s.sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!dal4) throw new Error('no DAL4');
    // As ramp draws it at check-in (release.ts): a whole minute, here 52 after the 14:00 start.
    dal4.release = { tick: 52 * 60 * TICK_HZ };
    const strip = (cs: string) => stripsOf(s).departures.find((x) => x.callsign === cs);
    expect(strip('DAL4')?.flags).toEqual(['REL 14:52']);
    expect(strip('JBU5')?.flags).toEqual([]);
  });

  it("a departure bound where the traffic manager has stopped departures (3B.5) flags GS and the city, before REL; another, none", () => {
    const s = createSession(loadAirport(testAirport), { seed: 1, level: 'peak' });
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', destination: 'ATL', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    addAircraft(s.sim, { callsign: 'JBU5', type: 'A320', terminal: 'T1', destination: 'LHR', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    const dal4 = s.sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    const tm = s.sim.world.trafficManager;
    if (!dal4 || !tm) throw new Error('no DAL4 or no traffic manager');
    dal4.release = { tick: 52 * 60 * TICK_HZ };
    const flags = (cs: string) => stripsOf(s).departures.find((x) => x.callsign === cs)?.flags;
    expect(flags('DAL4')).toEqual(['REL 14:52']);
    tm.groundStop = { destination: 'ATL', fromTick: 0, untilTick: 6000 };
    expect(flags('DAL4')).toEqual(['GS ATL', 'REL 14:52']);
    expect(flags('JBU5')).toEqual([]);
  });

  it('after a taxi: the route as the game understood it, in console syntax, and where it goes', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    send(s, 'DAL4 taxi 27 via #7 A A9 hs C');
    expect(stripsOf(s).departures[0]).toMatchObject({ where: '27', route: 'taxi 27 via #7 A A9 hs C', handoff: null });
  });

  it('after a correction: the corrected route, its other parts standing', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    send(s, 'DAL4 taxi ramp T2 via A');
    expect(stripsOf(s).departures[0]).toMatchObject({ where: 'T2', route: 'taxi ramp T2 via A' });
    send(s, 'DAL4 neg to 27');
    expect(stripsOf(s).departures[0]).toMatchObject({ where: '27', route: 'taxi 27 via A' });
  });

  it('a handoff said early marks the strip; the strip goes when tower takes the aircraft at its hold (Q), and its records with it', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    send(s, 'DAL4 taxi 27 via #7 A A9, monitor tower');
    expect(stripsOf(s).departures[0]).toMatchObject({ callsign: 'DAL4', handoff: '→TWR', crossing: null });
    // The route crosses 18/36 at aH1 (36 lands in the west configuration): asked, approved, cleared.
    runUntil(s, () => waitingOf(s.sim, 'DAL4')?.kind === 'crossing');
    send(s, 'DAL4 request-crossing');
    expect(stripsOf(s).departures[0]?.crossing).toBe('cross 36 requested');
    // Tower may hold it for the session's traffic first; it calls back when clear.
    runUntil(s, () => crossingRequests(s.sim).some((r) => r.callsign === 'DAL4' && r.state === 'approved'));
    expect(stripsOf(s).departures[0]?.crossing).toBe('cross 36 approved');
    send(s, 'DAL4 cross 36');
    expect(stripsOf(s).departures[0]?.crossing).toBe('cross 36 approved · cleared: cross 18/36');
    runUntil(s, () => getAircraft(s.sim, 'DAL4').controller === 'tower');
    expect(callsigns(s, ['DAL4'])).toEqual({ departures: [], arrivals: [] });
    expect(s.understood.has('DAL4')).toBe(false);
  });

  it("an arrival's gate: open at its terminal, none free, then waiting for one at the entrance; a departure has none", () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'UAL9', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    expect(stripsOf(s).arrivals[0]).toMatchObject({ callsign: 'UAL9', where: 'T2', gate: 'gate open' });
    // T2's two gates taken by parked arrivals (they turn around only after 35 min or more).
    addAircraft(s.sim, { callsign: 'AAL1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(s.sim, { callsign: 'AAL2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    expect(stripsOf(s).arrivals[0]).toMatchObject({ callsign: 'UAL9', gate: 'no gate free' });
    send(s, 'UAL9 taxi ramp T2 via A, monitor ramp');
    runUntil(s, () => waitingOf(s.sim, 'UAL9')?.kind === 'gate');
    expect(stripsOf(s).arrivals[0]).toMatchObject({ callsign: 'UAL9', handoff: '→RAMP', gate: 'waiting for a gate at T2' });
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    expect(stripsOf(s).departures[0]).toMatchObject({ callsign: 'DAL4', gate: null });
  });
});

describe('who needs the player, on the strip (review-fixes 1.3)', () => {
  const needOf = (s: Session, callsign: string) => {
    const bay = stripsOf(s);
    const strip = [...bay.departures, ...bay.arrivals].find((x) => x.callsign === callsign);
    if (!strip) throw new Error(`no strip for ${callsign}`);
    return strip.need;
  };

  it('a taxi, since it called; nothing once it has one', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'AAL1', type: 'A320', terminal: 'T2', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    runUntil(s, () => getAircraft(s.sim, 'AAL1').controller === 'ground');
    const called = s.calledAt.get('AAL1');
    expect(called).toBe(s.sim.world.tick);
    runUntil(s, () => s.sim.world.tick === (called ?? 0) + 50);
    expect(needOf(s, 'AAL1')).toEqual({ text: 'needs a taxi', sinceTick: called });
    send(s, 'AAL1 taxi ramp T2 via A');
    expect(needOf(s, 'AAL1')).toBeNull();
  });

  it('a handoff at its ramp entrance, since it stopped there; nothing as soon as it is handed off, the sim stepped or not', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'UAL9', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    send(s, 'UAL9 taxi ramp T2 via A');
    runUntil(s, () => waitingOf(s.sim, 'UAL9')?.kind === 'handoff');
    expect(needOf(s, 'UAL9')).toEqual({ text: 'needs a handoff to ramp', sinceTick: s.sim.world.tick });
    send(s, 'UAL9 monitor ramp');
    expect(needOf(s, 'UAL9')).toBeNull();
  });

  it('a crossing at a runway hold line: to ask tower; nothing while tower has it; then, approved, to say cross, since the approval', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    send(s, 'DAL4 taxi 27 via #7 A A9');
    runUntil(s, () => waitingOf(s.sim, 'DAL4')?.kind === 'crossing');
    expect(needOf(s, 'DAL4')).toEqual({ text: 'needs to cross 36: ask tower (R)', sinceTick: s.sim.world.tick });
    send(s, 'DAL4 request-crossing');
    expect(needOf(s, 'DAL4')).toBeNull();
    runUntil(s, () => crossingRequests(s.sim).some((r) => r.callsign === 'DAL4' && r.state === 'approved'));
    expect(needOf(s, 'DAL4')).toEqual({ text: 'needs to cross 36: approved, say "cross"', sinceTick: s.sim.world.tick });
    send(s, 'DAL4 cross 36');
    expect(needOf(s, 'DAL4')).toBeNull();
  });

  it('nothing while holding short of a taxiway as told (Q, 2026-12-11: occupied, not waiting)', () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    send(s, 'DAL4 taxi ramp T2 via #7 A hs C');
    runUntil(s, () => waitingOf(s.sim, 'DAL4')?.kind === 'hold-short');
    expect(needOf(s, 'DAL4')).toBeNull();
  });

  it("doesn't move the strip: one that called first stays first, whoever needs the player", () => {
    const s = session();
    addAircraft(s.sim, { callsign: 'UAL9', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    addAircraft(s.sim, { callsign: 'AAL1', type: 'A320', terminal: 'T2', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    runUntil(s, () => getAircraft(s.sim, 'AAL1').controller === 'ground');
    const order = () => ({ order: callsigns(s, ['UAL9', 'AAL1']).arrivals, needs: ['UAL9', 'AAL1'].filter((c) => needOf(s, c) !== null) });
    expect(order()).toEqual({ order: ['UAL9', 'AAL1'], needs: ['UAL9', 'AAL1'] });
    send(s, 'UAL9 taxi ramp T2 via A');
    expect(order()).toEqual({ order: ['UAL9', 'AAL1'], needs: ['AAL1'] });
  });
});
