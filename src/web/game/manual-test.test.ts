// The scripted twin of docs/phase1-manual-test.md (PLAN 1.13's acceptance): it plays the doc's
// steps on the doc's seed, exactly, through the session API the app uses. `submit` is what the
// console's Enter does; `requestCrossing` is what the R key does on a selected aircraft. It
// reacts only to the log lines Q sees, as the doc tells Q to. Keep the two in step: a change to
// one is a change to the other.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { getSession, getUnauthorizedCrossings } from '../../sim/sim.ts';
import { counterRows, scoreCounters } from './counters.ts';
import type { LogLine } from './event-log.ts';
import { sessionReport } from './report.ts';
import { advance, createSession, endByPlayer, requestCrossing, submit, type Session } from './session.ts';

/** The doc's URL: `?airport=KJFK&seed=5`. */
const SEED = 5;
const DEP = 'WJA3571';
const ARR = 'JBU7953';

/**
 * The doc's steps, in the order their cue appears in the log: the line Q waits for, and what Q
 * then does (a typed command, or 'R': click the aircraft on the map and press R).
 */
const STEPS: { cue: RegExp; action: string }[] = [
  { cue: /^WJA3571 taxiing on G$/, action: 'WJA3571 taxi 31L via G' },
  { cue: /^WJA3571 holding short of 4L at G$/, action: 'R' },
  { cue: /^TWR: WJA3571 cross 4L at G approved$/, action: 'WJA3571 cross 4L' },
  { cue: /^JBU7953 clear of 31R at W$/, action: 'JBU7953 taxi ramp T5 via C6 L:C R:W L:B R:DA L:A R:F' },
  { cue: /^WJA3571 holding short of 31L at Z$/, action: 'WJA3571 monitor tower' },
  { cue: /^JBU7953 holding short of 31R at W$/, action: 'R' },
  { cue: /^TWR: JBU7953 cross 31R at W approved$/, action: 'JBU7953 cross 31R' },
  { cue: /^WJA3571 took off 31L$/, action: '' },
  { cue: /^JBU7953 at the T5 ramp entrance F$/, action: 'JBU7953 monitor ramp' },
  { cue: /^JBU7953 arrived at T5 gate \S+$/, action: '' },
];

/** Plays the doc at 4× in 0.2 s frames (8 ticks each), as the app would. The log, and when each step's cue came. */
function play(): { session: Session; log: LogLine[]; cues: string[] } {
  const session = createSession(loadAirport(kjfkBase, kjfkOverrides), { seed: SEED, counters: scoreCounters() });
  session.controls.speed = 4;
  const log: LogLine[] = [];
  const cues: string[] = [];
  let next = 0;
  const act = (action: string, callsign: string) => {
    if (action === '') return;
    if (action === 'R') {
      log.push(...requestCrossing(session, callsign));
      return;
    }
    const result = submit(session, action);
    if (!result.ok) throw new Error(`the doc's command "${action}" doesn't parse: ${result.error.message}`);
    log.push(...result.lines);
  };
  // The doc's step 1 (3A.13): tower's default order would send JBU7953 off 31R on the terminal
  // side; the doc's route crosses 31R from W, so the player lists W first (P.19).
  act('tower exits 31R W', '');
  // 20 sim minutes is about twice what the steps take.
  for (let t = 0; t < 20 * 60 && next < STEPS.length; t += 0.8) {
    for (const line of advance(session, 0.2)) {
      log.push(line);
      const step = STEPS[next];
      if (step && step.cue.test(line.text)) {
        cues.push(`${line.time} ${line.text}`);
        next += 1;
        act(step.action, line.callsign ?? '');
      }
    }
  }
  return { session, log, cues };
}

describe('the Phase 1 manual test (docs/phase1-manual-test.md), scripted', () => {
  it('KJFK seed 5: WJA3571 from T4 to takeoff on 31L and JBU7953 from 31R to its T5 gate, each crossing a runway with tower’s approval; the counters show 1 and 1', () => {
    const { session, log, cues } = play();
    // Every step's cue came, in the doc's order, at about the doc's times.
    expect(cues.map((c) => c.replace(/^\S+ /, ''))).toEqual([
      'WJA3571 taxiing on G',
      'WJA3571 holding short of 4L at G',
      'TWR: WJA3571 cross 4L at G approved',
      'JBU7953 clear of 31R at W',
      'WJA3571 holding short of 31L at Z',
      'JBU7953 holding short of 31R at W',
      'TWR: JBU7953 cross 31R at W approved',
      'WJA3571 took off 31L',
      'JBU7953 at the T5 ramp entrance F',
      expect.stringMatching(/^JBU7953 arrived at T5 gate /),
    ]);
    // The doc's times, as "m:ss": each within a minute of what the doc says.
    const doc = ['3:43', '4:20', '4:23', '5:53', '7:12', '7:49', '7:52', '8:34', '10:57', '12:29'];
    const seconds = (t: string) => t.split(':').reduce((s, x) => s * 60 + Number(x), 0);
    cues.forEach((c, i) => expect(Math.abs(seconds(c.split(' ')[0] ?? '') - seconds(doc[i] ?? '')), c).toBeLessThanOrEqual(60));

    // The scoring points: the departure at takeoff, the arrival at its gate.
    expect(session.sim.world.score.departures.map((m) => m.callsign)).toEqual([DEP]);
    expect(session.sim.world.score.arrivals.map((m) => m.callsign)).toEqual([ARR]);
    // The counters, as the panel shows them.
    const shown = counterRows(session.counters.read());
    expect(shown.slice(0, 3)).toEqual([
      { label: 'Departures', value: '1' },
      { label: 'Arrivals', value: '1' },
      { label: 'Total', value: '2' },
    ]);
    // Both crossings were approved before they were made, and the session is still on.
    expect(getUnauthorizedCrossings(session.sim)).toEqual([]);
    expect(getSession(session.sim)).toEqual({ state: 'running' });
    expect(session.sim.world.rules.gridlocks).toEqual([]);
    // Nothing the doc's player typed was refused.
    expect(log.filter((l) => l.kind === 'unable' && (l.callsign === DEP || l.callsign === ARR))).toEqual([]);
    // The player ends it (3A.5): the report counts the two, and no unauthorized crossing.
    endByPlayer(session);
    const report = sessionReport(session);
    expect(report?.ended).toEqual(['You ended it.']);
    expect(report?.rows.map((r) => [r.label, 'total' in r ? r.total : r.value])).toEqual([
      ['Played', expect.stringMatching(/^\d+:\d\d$/)],
      ['Departures', 1],
      ['Arrivals at gate', 1],
      ['Total', 2],
      ['Unauthorized crossings', '0'],
      ['Gridlocks', '0'],
      ['Tows', '0'],
      ['Missed release windows', '0'],
      // The doc's player answers only these two, so others wait on them (3B.6).
      ['ATC delay', expect.stringMatching(/^\d+ min/)],
    ]);
  }, 60_000);
});
