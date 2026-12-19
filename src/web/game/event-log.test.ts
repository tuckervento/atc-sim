import { describe, expect, it } from 'vitest';
import type { Taxi } from '../../sim/commands.ts';
import type { SimEvent } from '../../sim/sim.ts';
import { formatSimTime, initialLog, logEvents, logShows, type LogContext, type LogLine } from './event-log.ts';

const CONTEXT: LogContext = {
  tickHz: 10,
  gateLabel: (id) => {
    if (id === 'g1') return 'T4 gate B25';
    throw new Error(`no gate ${id}`);
  },
};

/** The lines for `events` from a fresh log. */
function lines(...events: SimEvent[]): LogLine[] {
  return logEvents(initialLog(), events, CONTEXT).lines;
}

describe('logEvents: the pilots calling ground', () => {
  it('a check-in gives the taxilane and the ATIS letter the pilot has, stamped with its sim time', () => {
    expect(lines({ tick: 7240, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: 'O', release: null })).toEqual([
      { tick: 7240, time: '12:04', kind: 'pilot', callsign: 'DAL4', text: 'DAL4 taxiing on KF, information O' },
    ]);
    expect(lines({ tick: 10, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: null, release: null })[0]?.text).toBe('DAL4 taxiing on KF');
  });

  it('clear of the runway gives the runway and the exit, if it has a name', () => {
    expect(lines({ tick: 600, type: 'clear-of-runway', callsign: 'UAE202', runwayEnd: '31L', exit: 'KE', exitId: 'x1' })).toEqual([
      { tick: 600, time: '1:00', kind: 'pilot', callsign: 'UAE202', text: 'UAE202 clear of 31L at KE' },
    ]);
    expect(lines({ tick: 600, type: 'clear-of-runway', callsign: 'UAE202', runwayEnd: '31R', exit: null, exitId: 'x2' })[0]?.text).toBe('UAE202 clear of 31R');
  });
});

describe('logEvents: at an open taxi\'s limit (3D.4)', () => {
  it('the pilot reports holding short of the limit: a taxiway, or a runway at its hold line', () => {
    const taxiway: SimEvent = { tick: 10, type: 'arrived', callsign: 'DAL4', destination: { kind: 'limit', target: { kind: 'taxiway', name: 'B' }, stop: { index: 3, aheadM: 10, holdShort: null } } };
    expect(lines(taxiway)).toEqual([{ tick: 10, time: '0:01', kind: 'pilot', callsign: 'DAL4', text: 'DAL4 holding short of B' }]);
    const runway: SimEvent = { tick: 10, type: 'arrived', callsign: 'DAL4', destination: { kind: 'limit', target: { kind: 'runway', name: '4L' }, stop: { index: 3, aheadM: 0, holdShort: 'h1' } } };
    const context: LogContext = { ...CONTEXT, holdLine: (id) => (id === 'h1' ? { runways: ['4L'], taxiway: 'B' } : { runways: [], taxiway: null }) };
    expect(logEvents(initialLog(), [runway], context).lines.map((l) => l.text)).toEqual(['DAL4 holding short of 4L at B']);
  });
});

describe('logEvents: ramp metering (3B.4)', () => {
  it('says when ramp starts holding departures at the gate, and why, and when it releases them', () => {
    expect(
      lines(
        { tick: 10, type: 'metering', callsign: null, on: true, cause: 'traffic' },
        { tick: 20, type: 'metering', callsign: null, on: true, cause: 'player' },
        { tick: 30, type: 'metering', callsign: null, on: false, cause: null },
      ).map((l) => [l.kind, l.text]),
    ).toEqual([
      ['info', 'RAMP: holding departures at the gate, lines backed up'],
      ['info', 'RAMP: holding departures at the gate, lines backed up (your congestion)'],
      ['info', 'RAMP: departures released'],
    ]);
  });
});

describe('logEvents: the ATIS (3C.1)', () => {
  it('says the new letter when it changes, as an info line, and a check-in carries the letter', () => {
    const events: SimEvent[] = [
      { tick: 10, type: 'atis-changed', callsign: null, letter: 'P', previous: 'O' },
      { tick: 20, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: 'P', release: null },
    ];
    expect(logEvents(initialLog(), events, CONTEXT).lines.map((l) => [l.kind, l.callsign, l.text])).toEqual([
      ['info', null, 'ATIS: information P is current'],
      ['pilot', 'DAL4', 'DAL4 taxiing on KF, information P'],
    ]);
  });
});

describe('logEvents: the traffic manager (3B.5)', () => {
  it('says a ground stop with those out that it holds, its lifting, and a new release time', () => {
    const context: LogContext = { ...CONTEXT, clock: (tick) => (tick === 7200 ? '14:12' : '?') };
    const events: SimEvent[] = [
      { tick: 10, type: 'ground-stop-issued', callsign: null, destination: 'ATL', untilTick: 7200, affected: ['DAL4', 'DAL1204'] },
      { tick: 20, type: 'ground-stop-lifted', callsign: null, destination: 'ATL' },
      { tick: 30, type: 'release-changed', callsign: 'DAL4', releaseTick: null, newReleaseTick: 7200 },
    ];
    expect(logEvents(initialLog(), events, context).lines.map((l) => [l.kind, l.callsign, l.text])).toEqual([
      ['info', null, 'TMU: ground stop ATL until 14:12 (DAL4, DAL1204)'],
      ['info', null, 'TMU: ground stop ATL lifted'],
      ['info', 'DAL4', 'TMU: DAL4 new release 14:12'],
    ]);
  });
});

describe('logEvents: a missed release window (3B.2)', () => {
  it('says the new release as a time of day', () => {
    const context: LogContext = { ...CONTEXT, clock: (tick) => (tick === 7200 ? '15:07' : '?') };
    const event: SimEvent = { tick: 3000, type: 'release-missed', callsign: 'DAL4', releaseTick: 600, newReleaseTick: 7200, yours: false };
    const text = (e: SimEvent) => logEvents(initialLog(), [e], context).lines;
    expect(text(event)).toEqual([{ tick: 3000, time: '5:00', kind: 'info', callsign: 'DAL4', text: 'DAL4 missed its release window: new release 15:07' }]);
    // The player's (3B.6).
    expect(text({ ...event, yours: true })).toMatchObject([{ text: 'DAL4 missed its release window (yours): new release 15:07' }]);
  });
});

describe('logEvents: an unauthorized crossing (3B.9; playtest B: 7 in the report, none noticed)', () => {
  it('is said as it happens, as a warning: who, which runway, where', () => {
    const context: LogContext = { ...CONTEXT, holdLine: () => ({ runways: ['31L'], taxiway: 'KE' }) };
    const event: SimEvent = { tick: 600, type: 'unauthorized-crossing', callsign: 'DAL4', holdShort: 'h1', runways: ['13R/31L'] };
    expect(logEvents(initialLog(), [event], context).lines).toEqual([
      { tick: 600, time: '1:00', kind: 'unable', callsign: 'DAL4', text: "UNAUTHORIZED CROSSING: DAL4 crossed 31L at KE without tower's approval" },
    ]);
  });
});

describe('logEvents: what happened', () => {
  it('arrived at its gate, as the gate reads; took off; went around, with the reason', () => {
    expect(
      lines(
        { tick: 10, type: 'arrived-at-gate', callsign: 'UAE202', gate: 'g1' },
        { tick: 20, type: 'took-off', callsign: 'DAL4', runwayEnd: '31L' },
        { tick: 30, type: 'go-around', callsign: 'JBU9', runwayEnd: '31R', reason: 'runway occupied' },
      ),
    ).toEqual([
      { tick: 10, time: '0:01', kind: 'info', callsign: 'UAE202', text: 'UAE202 arrived at T4 gate B25' },
      { tick: 20, time: '0:02', kind: 'info', callsign: 'DAL4', text: 'DAL4 took off 31L' },
      { tick: 30, time: '0:03', kind: 'info', callsign: 'JBU9', text: 'JBU9 going around 31R: runway occupied' },
    ]);
  });

  it("tower's exit priorities: set, cleared, or refused with the reason (P.19)", () => {
    expect(
      lines(
        { tick: 10, type: 'exit-priorities', callsign: null, runwayEnd: '31R', exits: ['U2', 'C5'] },
        { tick: 20, type: 'exit-priorities', callsign: null, runwayEnd: '31R', exits: [] },
        { tick: 30, type: 'exit-priorities-unable', callsign: null, runwayEnd: '31R', reason: 'runway 31R has no exit ZZ (its exits: D, U2)' },
      ),
    ).toEqual([
      { tick: 10, time: '0:01', kind: 'info', callsign: null, text: 'Tower exits 31R: U2 C5' },
      { tick: 20, time: '0:02', kind: 'info', callsign: null, text: 'Tower exits 31R cleared' },
      { tick: 30, time: '0:03', kind: 'unable', callsign: null, text: 'Tower exits 31R unable: runway 31R has no exit ZZ (its exits: D, U2)' },
    ]);
  });

  it("warm start's full terminal (3A.10): how many it parked of how many, info", () => {
    expect(lines({ tick: 0, type: 'warm-start-short', callsign: null, terminal: 'T1', wanted: 6, parked: 3 })).toEqual([
      { tick: 0, time: '0:00', kind: 'info', callsign: null, text: 'T1 opens with its gates full: 3 aircraft parked of the 6 its traffic would hold' },
    ]);
  });

  it('a gridlock (3A.8): the line the context gives, info, about no one aircraft; a log without one throws', () => {
    const gridlock = { tick: 7240, aircraft: [], sinceTick: 6640, origin: 'player' as const };
    const withLine: LogContext = { ...CONTEXT, gridlockLine: (g) => `GRIDLOCK since ${g.sinceTick}` };
    expect(logEvents(initialLog(), [{ tick: 7240, type: 'gridlock', callsign: null, gridlock }], withLine).lines).toEqual([
      { tick: 7240, time: '12:04', kind: 'info', callsign: null, text: 'GRIDLOCK since 6640' },
    ]);
    expect(() => lines({ tick: 7240, type: 'gridlock', callsign: null, gridlock })).toThrow('the log has no gridlockLine');
  });

  it("a tug (3A.8): called, with about how long; refused, with why; attached and done, clear of which junction", () => {
    expect(
      lines(
        { tick: 600, type: 'tow-called', callsign: 'DAL4', dueTick: 1800 },
        { tick: 610, type: 'tow-refused', callsign: 'JBU9', reason: 'on a runway' },
        { tick: 1800, type: 'tow-started', callsign: 'DAL4', junction: 'A/TC' },
        { tick: 2900, type: 'tow-finished', callsign: 'DAL4', junction: 'A/TC' },
      ),
    ).toEqual([
      { tick: 600, time: '1:00', kind: 'info', callsign: 'DAL4', text: 'DAL4: tug called, here in about 2 min' },
      { tick: 610, time: '1:01', kind: 'unable', callsign: 'JBU9', text: 'JBU9: no tug: on a runway' },
      { tick: 1800, time: '3:00', kind: 'info', callsign: 'DAL4', text: 'DAL4: tug attached, towing back clear of A/TC' },
      { tick: 2900, time: '4:50', kind: 'info', callsign: 'DAL4', text: 'DAL4 towed clear of A/TC, tug gone: waiting for instructions' },
    ]);
  });

  it('a tug called off (3A.17) says so', () => {
    expect(lines({ tick: 700, type: 'tow-cancelled', callsign: 'DAL4' })).toEqual([
      { tick: 700, time: '1:10', kind: 'info', callsign: 'DAL4', text: 'DAL4: tug called off' },
    ]);
  });

  it('shows no line for the events that are only bookkeeping, or that the map already shows', () => {
    const taxi: Taxi = { type: 'taxi', to: { kind: 'runway', name: '31L' }, via: [{ taxiway: 'A', turn: null }], holdShort: [] };
    const quiet: SimEvent[] = [
      { tick: 1, type: 'command-applied', callsign: 'DAL4', instruction: taxi },
      { tick: 1, type: 'entered-runway', callsign: 'DAL4', holdShort: 'h1', runways: ['13R/31L'], cleared: true },
      { tick: 1, type: 'crossed-runway', callsign: 'DAL4', runway: '13R/31L' },
      { tick: 1, type: 'stopped-for-traffic', callsign: 'DAL4', behind: 'JBU1' },
      { tick: 1, type: 'crossing-requested', callsign: 'DAL4', runway: null },
      { tick: 1, type: 'tower-accepted', callsign: 'DAL4', runwayEnd: '31L' },
      { tick: 1, type: 'lining-up', callsign: 'DAL4', runwayEnd: '31L' },
      { tick: 1, type: 'takeoff-roll', callsign: 'DAL4', runwayEnd: '31L' },
      { tick: 1, type: 'departed', callsign: 'DAL4', runwayEnd: '31L' },
      { tick: 1, type: 'landed', callsign: 'UAE202', runwayEnd: '31L' },
      { tick: 1, type: 'pushback', callsign: 'DAL4', gate: 'g1' },
      { tick: 1, type: 'ramp-accepted', callsign: 'UAE202', rampHandoff: 'rhKG', gate: 'g1' },
      { tick: 1, type: 'say-again-callsign', callsign: null },
    ];
    expect(lines(...quiet)).toEqual([]);
  });
});

describe("logEvents: the player's instruction didn't take", () => {
  const taxi: Taxi = { type: 'taxi', to: { kind: 'runway', name: '31L' }, via: [{ taxiway: 'A', turn: null }], holdShort: [] };

  it('unable, with the instruction and the reason', () => {
    expect(lines({ tick: 50, type: 'unable', callsign: 'DAL4', instruction: taxi, reason: "taxiways A and KE don't connect" })).toEqual([
      { tick: 50, time: '0:05', kind: 'unable', callsign: 'DAL4', text: "DAL4 unable (taxi): taxiways A and KE don't connect" },
    ]);
  });

  it("ramp-waiting: ramp's reply to an arrival it has no gate for, at its entrance", () => {
    expect(lines({ tick: 40, type: 'ramp-waiting', callsign: 'AAL3885', rampHandoff: 'rhS', terminal: 'T8' })).toEqual([
      { tick: 40, time: '0:04', kind: 'tower', callsign: 'AAL3885', text: 'RAMP: AAL3885 waiting for a gate at T8' },
    ]);
  });

  it("ramp-entrance-closed: the entrance an arrival is cleared to has no gate for it, and which entrances still do (3A.11)", () => {
    expect(lines({ tick: 40, type: 'ramp-entrance-closed', callsign: 'BAW9506', rampHandoff: 'rhNC', entrance: 'NC', terminal: 'T8', others: ['TA'] })).toEqual([
      { tick: 40, time: '0:04', kind: 'tower', callsign: 'BAW9506', text: 'RAMP: BAW9506 no gate from NC (TA has one)' },
    ]);
    expect(lines({ tick: 40, type: 'ramp-entrance-closed', callsign: 'BAW9506', rampHandoff: 'rhNC', entrance: 'NC', terminal: 'T8', others: ['TA', 'NB'] })[0]?.text).toBe('RAMP: BAW9506 no gate from NC (TA, NB have one)');
    expect(lines({ tick: 40, type: 'ramp-entrance-closed', callsign: 'BAW9506', rampHandoff: 'rhNC', entrance: 'NC', terminal: 'T8', others: [] })[0]?.text).toBe('RAMP: BAW9506 no gate from NC (no other entrance has one)');
  });

  it('ambiguous: which way on the taxiway, and how to say it', () => {
    expect(lines({ tick: 50, type: 'ambiguous', callsign: 'DAL4', instruction: taxi, node: 'n1', at: 'A/KE', taxiway: 'KE', edges: ['e1', 'e2'] })).toEqual([
      { tick: 50, time: '0:05', kind: 'unable', callsign: 'DAL4', text: 'DAL4 unable (taxi): which way on KE at A/KE? Give the turn, L:KE or R:KE' },
    ]);
  });

  it("not on ground's frequency, saying whose it is; and a callsign the sim doesn't have", () => {
    expect(lines({ tick: 50, type: 'not-on-frequency', callsign: 'UAE202', controller: 'tower' }, { tick: 51, type: 'unknown-callsign', callsign: 'DAL44' })).toEqual([
      { tick: 50, time: '0:05', kind: 'unable', callsign: 'UAE202', text: "UAE202 is on tower's frequency, not yours: no reply" },
      { tick: 51, time: '0:05', kind: 'unable', callsign: 'DAL44', text: 'No aircraft DAL44' },
    ]);
  });
});

describe("logEvents: tower's crossing replies", () => {
  const approved = (tick: number, taxiway: string | null): Extract<SimEvent, { type: 'crossing-approved' }> => ({
    tick,
    type: 'crossing-approved',
    callsign: 'DAL4',
    runways: ['13R/31L'],
    designators: ['31L'],
    taxiway,
    holdShort: 'h1',
    group: ['DAL4'],
  });

  it('approved: the runway as tower says it, and the taxiway', () => {
    expect(lines(approved(100, 'KE'))).toEqual([{ tick: 100, time: '0:10', kind: 'tower', callsign: 'DAL4', text: 'TWR: DAL4 cross 31L at KE approved' }]);
    expect(lines(approved(100, null))[0]?.text).toBe('TWR: DAL4 cross 31L approved');
    expect(lines({ ...approved(100, 'J'), runways: ['4L/22R', '4R/22L'], designators: ['4L', '4R'] })[0]?.text).toBe('TWR: DAL4 cross 4L and 4R at J approved');
  });

  it("held, with tower's reason; its later approval is the callback, and only that one", () => {
    const held: SimEvent = { tick: 100, type: 'crossing-held', callsign: 'DAL4', runways: ['13R/31L'], designators: ['31L'], reason: 'traffic on final', group: ['DAL4'] };
    const first = logEvents(initialLog(), [held], CONTEXT);
    expect(first.lines).toEqual([{ tick: 100, time: '0:10', kind: 'tower', callsign: 'DAL4', text: 'TWR: DAL4 hold short of 31L, traffic on final; will call back' }]);
    // In a later batch, as in the app: the log remembers the hold.
    const callback = logEvents(first.state, [approved(900, 'KE')], CONTEXT);
    expect(callback.lines.map((l) => l.text)).toEqual(['TWR callback: DAL4 cross 31L at KE approved']);
    expect(logEvents(callback.state, [approved(1500, 'KE')], CONTEXT).lines.map((l) => l.text)).toEqual(['TWR: DAL4 cross 31L at KE approved']);
  });

  it('a set asked for together: one line naming them all, on the first one\'s event (crossings 4)', () => {
    const two = ['DAL4', 'UAL5'];
    const at = (callsign: string, taxiway: string) => ({ ...approved(100, taxiway), callsign, group: two });
    expect(lines(at('DAL4', 'D'), at('UAL5', 'D'))).toEqual([{ tick: 100, time: '0:10', kind: 'tower', callsign: 'DAL4', text: 'TWR: DAL4 and UAL5 cross 31L at D approved' }]);
    expect(lines(at('DAL4', 'D'), at('UAL5', 'C')).map((l) => l.text)).toEqual(['TWR: DAL4 at D and UAL5 at C cross 31L approved']);
    const three = { ...approved(100, 'D'), group: ['DAL4', 'UAL5', 'JBU7'] };
    expect(lines(three, { ...three, callsign: 'UAL5' }, { ...three, callsign: 'JBU7' }).map((l) => l.text)).toEqual(['TWR: DAL4, UAL5 and JBU7 cross 31L at D approved']);
    const held = (callsign: string): SimEvent => ({ tick: 100, type: 'crossing-held', callsign, runways: ['13R/31L'], designators: ['31L'], reason: 'no room beyond the runway', group: two });
    const first = logEvents(initialLog(), [held('DAL4'), held('UAL5')], CONTEXT);
    expect(first.lines.map((l) => l.text)).toEqual(['TWR: DAL4 and UAL5 hold short of 31L, no room beyond the runway; will call back']);
    expect(logEvents(first.state, [at('DAL4', 'D'), at('UAL5', 'D')], CONTEXT).lines.map((l) => l.text)).toEqual(['TWR callback: DAL4 and UAL5 cross 31L at D approved']);
    const unable = (callsign: string): SimEvent => ({ tick: 30, type: 'crossing-unable', callsign, reason: 'not the same runway: DAL4 31L, UAL5 4L', group: two });
    expect(lines(unable('DAL4'), unable('UAL5')).map((l) => l.text)).toEqual(['TWR: DAL4 and UAL5 unable crossing: not the same runway: DAL4 31L, UAL5 4L']);
  });

  it("unable and cancelled, with tower's reason; either ends a hold", () => {
    const unable: SimEvent = { tick: 30, type: 'crossing-unable', callsign: 'DAL4', reason: "no runway crossing on DAL4's route", group: ['DAL4'] };
    const cancelled: SimEvent = { tick: 40, type: 'crossing-cancelled', callsign: 'DAL4', runways: ['13R/31L'], designators: ['31L'], reason: 'landing traffic' };
    expect(lines(unable, cancelled)).toEqual([
      { tick: 30, time: '0:03', kind: 'tower', callsign: 'DAL4', text: "TWR: DAL4 unable crossing: no runway crossing on DAL4's route" },
      { tick: 40, time: '0:04', kind: 'tower', callsign: 'DAL4', text: 'TWR: DAL4 crossing 31L cancelled: landing traffic' },
    ]);
    const held: SimEvent = { tick: 10, type: 'crossing-held', callsign: 'DAL4', runways: ['13R/31L'], designators: ['31L'], reason: 'traffic on final', group: ['DAL4'] };
    for (const end of [unable, cancelled]) {
      const after = logEvents(initialLog(), [held, end], CONTEXT).state;
      expect(logEvents(after, [approved(900, 'KE')], CONTEXT).lines[0]?.text).toBe('TWR: DAL4 cross 31L at KE approved');
    }
  });
});
describe('logShows (3A.25: ?log=full|quiet)', () => {
  const event = (type: SimEvent['type']) => ({ type });

  it('quiet leaves out the pilots\' calls, which are in the radio log', () => {
    for (const type of ['check-in', 'clear-of-runway', 'arrived', 'holding-short', 'still-holding-short'] as const) expect(logShows('quiet', event(type)), type).toBe(false);
  });

  it('quiet leaves out the routine events', () => {
    for (const type of ['took-off', 'arrived-at-gate', 'turnaround', 'towed-to-hangar', 'atis-changed'] as const) expect(logShows('quiet', event(type)), type).toBe(false);
  });

  it('quiet keeps answers, refusals, warnings and the traffic manager', () => {
    const kept = [
      ...(['crossing-approved', 'crossing-held', 'crossing-unable', 'crossing-cancelled', 'ramp-waiting', 'ramp-entrance-closed'] as const),
      ...(['unable', 'ambiguous', 'not-on-frequency', 'unknown-callsign', 'tow-refused', 'exit-priorities', 'exit-priorities-unable'] as const),
      ...(['unauthorized-crossing', 'gridlock', 'go-around', 'metering', 'warm-start-short', 'session-ended'] as const),
      ...(['ground-stop-issued', 'ground-stop-lifted', 'release-changed', 'release-missed'] as const),
      ...(['tow-called', 'tow-cancelled', 'tow-started', 'tow-finished'] as const),
    ];
    for (const type of kept) expect(logShows('quiet', event(type)), type).toBe(true);
  });

  it('full says everything', () => {
    for (const type of ['check-in', 'arrived', 'took-off', 'atis-changed', 'unable'] as const) expect(logShows('full', event(type)), type).toBe(true);
  });
});

describe('formatSimTime', () => {
  it('stamps sim time since the start as m:ss, and h:mm:ss from the first hour', () => {
    expect(formatSimTime(0)).toBe('0:00');
    expect(formatSimTime(9.95)).toBe('0:09');
    expect(formatSimTime(724)).toBe('12:04');
    expect(formatSimTime(3723)).toBe('1:02:03');
  });
});
