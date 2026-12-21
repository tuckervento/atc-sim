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

/** The doc's URL: `?airport=KJFK&seed=5&errors=off` (pilots' mistakes off, so no ATIS either, 3C.2). */
const SEED = 5;
const DEP = 'WJA3571';
const ARR = 'JBU7953';
/** The doc's times for steps 2–10 (STEPS' order), from its table. */
const DOC_TIMES = ['4:25', '5:02', '5:53', '7:51', '7:51', '7:55', '9:13', '11:07', '11:48'];

/**
 * The doc's steps (in the doc's order) and whose each is: the line Q waits for, and what Q then
 * does (a typed command, or 'R': click the aircraft on the map and press R). Each aircraft's steps
 * come in order; the two aircraft's interleave as they happen (the doc: steps 5 and 6 can come
 * either way round, a few seconds apart).
 */
const STEPS: { who: typeof DEP | typeof ARR; cue: RegExp; action: string }[] = [
  { who: DEP, cue: /^WJA3571 taxiing on G$/, action: 'WJA3571 taxi 31L via G' },
  // 4L/22R isn't in use on the 31s: the player's cross alone, no request (crossings 3).
  { who: DEP, cue: /^WJA3571 holding short of 4L at G$/, action: 'WJA3571 cross 4L' },
  { who: ARR, cue: /^JBU7953 clear of 31R at W$/, action: 'JBU7953 taxi ramp T5 via C6 L:C R:W L:B R:DA L:A R:F' },
  { who: DEP, cue: /^WJA3571 holding short of 31L at Z$/, action: 'WJA3571 monitor tower' },
  { who: ARR, cue: /^JBU7953 holding short of 31R at W$/, action: 'R' },
  { who: ARR, cue: /^TWR: JBU7953 cross 31R at W approved$/, action: 'JBU7953 cross 31R' },
  { who: DEP, cue: /^WJA3571 took off 31L$/, action: '' },
  { who: ARR, cue: /^JBU7953 at the T5 ramp entrance F$/, action: 'JBU7953 monitor ramp' },
  { who: ARR, cue: /^JBU7953 arrived at T5 gate \S+$/, action: '' },
];

/** A step's cue as it came: the step's index in STEPS, and the log line ("m:ss text"). */
interface Cue {
  step: number;
  line: string;
}

/** Plays the doc at 4× in 0.2 s frames (8 ticks each), as the app would. The log, and when each step's cue came. */
function play(): { session: Session; log: LogLine[]; cues: Cue[] } {
  const session = createSession(loadAirport(kjfkBase, kjfkOverrides), { seed: SEED, counters: scoreCounters() });
  session.controls.speed = 4;
  const log: LogLine[] = [];
  const cues: Cue[] = [];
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
  // Each aircraft's next step: the first of its steps whose cue hasn't come.
  const nextOf = (who: string) => STEPS.findIndex((s, i) => s.who === who && !cues.some((c) => c.step === i));
  // The doc's step 1 (3A.13): tower's default order would send JBU7953 off 31R on the terminal
  // side; the doc's route crosses 31R from W, so the player lists W first (P.19).
  act('tower exits 31R W', '');
  // 20 sim minutes is about twice what the steps take.
  for (let t = 0; t < 20 * 60 && cues.length < STEPS.length; t += 0.8) {
    for (const line of advance(session, 0.2)) {
      log.push(line);
      for (const who of [DEP, ARR]) {
        const i = nextOf(who);
        const step = STEPS[i];
        if (!step || !step.cue.test(line.text)) continue;
        cues.push({ step: i, line: `${line.time} ${line.text}` });
        act(step.action, line.callsign ?? '');
      }
    }
  }
  return { session, log, cues };
}

describe('the Phase 1 manual test (docs/phase1-manual-test.md), scripted', () => {
  it('KJFK seed 5: WJA3571 from T4 to takeoff on 31L, across 4L on its own clearance, and JBU7953 from 31R to its T5 gate, across 31R with tower’s approval; the counters show 1 and 1', () => {
    const { session, log, cues } = play();
    // Every step's cue came, each aircraft's in the doc's order, at about the doc's times.
    const text = (c: Cue) => c.line.replace(/^\S+ /, '');
    const byStep = [...cues].sort((a, b) => a.step - b.step);
    expect(byStep.map(text)).toEqual([
      expect.stringMatching(/^WJA3571 taxiing on G$/),
      'WJA3571 holding short of 4L at G',
      'JBU7953 clear of 31R at W',
      'WJA3571 holding short of 31L at Z',
      'JBU7953 holding short of 31R at W',
      'TWR: JBU7953 cross 31R at W approved',
      'WJA3571 took off 31L',
      'JBU7953 at the T5 ramp entrance F',
      expect.stringMatching(/^JBU7953 arrived at T5 gate /),
    ]);
    // The doc's times (steps 2–10), as "m:ss": each within a minute of what the doc says.
    const doc = DOC_TIMES;
    const seconds = (t: string) => t.split(':').reduce((s, x) => s * 60 + Number(x), 0);
    byStep.forEach((c) => expect(Math.abs(seconds(c.line.split(' ')[0] ?? '') - seconds(doc[c.step] ?? '')), c.line).toBeLessThanOrEqual(60));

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
    // No crossing was unauthorized (31R's approved first, 4L's not tower's), and the session is still on.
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
      ['Played', expect.stringMatching(/^\d+:\d\d \(\d+:\d\d real time\)$/)],
      ['Departures', 1],
      ['Arrivals at gate', 1],
      ['Total', 2],
      ['Unauthorized crossings', '0'],
      ['Gridlocks', '0'],
      ['Tows', '0'],
      ['Missed release windows', '0'],
      // The doc's player answers only these two, so others wait on them (3B.6).
      ['ATC delay', expect.stringMatching(/^\d+ min/)],
      ['ATC delay per flight', expect.stringMatching(/^\d+\.\d min \(\d+ flights\)$/)],
    ]);
  }, 60_000);
});
