import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, routeStartOf, TICK_HZ } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { Radio, type Clock } from '../../voice/radio.ts';
import { silentSink } from '../../voice/silent-sink.ts';
import { voiceNamed } from '../../voice/voices.ts';
import { formatSimTime, type LogDetail } from './event-log.ts';
import type { ErrorRate } from './params.ts';
import { filterLog, filterLabel, NOT_UNDERSTOOD, NOTHING_HEARD, typedRow, type RadioLogEntry } from './radio-log.ts';
import { extendTo, sendText, startDraft } from './route-draw.ts';
import { advance, applyHeard, createSession, requestCrossing, submit, type Session } from './session.ts';
import { createSpeaker, type Speaker } from './voice.ts';

const TEST = loadAirport(testAirport);

/** A clock that moves only when told, running due timers in order (as voice.test.ts's). */
class FakeClock implements Clock {
  t = 0;
  private timers: Array<{ id: number; at: number; fn: () => void }> = [];
  private nextId = 1;
  now(): number {
    return this.t;
  }
  setTimer(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + ms, fn });
    return id;
  }
  clearTimer(id: unknown): void {
    this.timers = this.timers.filter((x) => x.id !== id);
  }
  advanceTo(t: number): void {
    for (;;) {
      const due = this.timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = t;
  }
}

/**
 * A TEST session on the silent radio (each line 2 s on a fake clock), with DAL4, a T1 departure,
 * at ramp 7's edge (rb7), on ground's frequency.
 */
function silent(logDetail: LogDetail = 'full', errors: ErrorRate = 'off'): { session: Session; speaker: Speaker; clock: FakeClock; radio: Radio } {
  const clock = new FakeClock();
  const radio = new Radio(silentSink(clock, () => 2000), clock);
  const speaker = createSpeaker({ airport: TEST, seed: 1, radio, replayed: () => false });
  const session = createSession(TEST, { seed: 1, radio: speaker, logDetail, errors });
  addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  return { session, speaker, clock, radio };
}

function send(session: Session, text: string): void {
  const result = submit(session, text);
  if (!result.ok) throw new Error(`"${text}": ${result.error.message}`);
}

/** An entry as one short string: who, and what. */
const brief = (e: RadioLogEntry) => (e.kind === 'player' ? `YOU: ${e.said}` : `${e.callsign}: ${e.text}`);

describe("typedRow: the session log's row for a typed, drawn or key transmission (3A.7)", () => {
  it("carries the text, the callsign and the sim's answer, an unable with its event-log text", () => {
    const v = silent();
    const text = 'DAL4 taxi 27 via #7 Q';
    const result = submit(v.session, text);
    if (!result.ok) throw new Error(result.error.message);
    const row = typedRow(text, 'DAL4', result.events, v.session.logContext);
    expect(row).toMatchObject({ kind: 'typed', text, callsign: 'DAL4' });
    expect(row.answer).toHaveLength(1);
    expect(row.answer[0]?.event).toBe('unable');
    expect(row.answer[0]?.text).toMatch(/^DAL4 unable \(taxi\): /);
  });
});

describe('the radio log (3A.7): a transcript of the frequency', () => {
  it('a typed command is the player\'s line with its text, then the pilot\'s readback as it airs', () => {
    const v = silent();
    send(v.session, 'DAL4 taxi 27 via #7 A A9');
    v.clock.advanceTo(v.clock.t + 5000);
    const readback = v.speaker.trace.filter((t) => t.callsign === 'DAL4');
    expect(readback).toHaveLength(1);
    expect(v.session.radioLog.map(brief)).toEqual(['YOU: DAL4 taxi 27 via #7 A A9', `DAL4: ${readback[0]?.text}`]);
    expect(v.session.radioLog[0]).toMatchObject({ kind: 'player', callsign: 'DAL4' });
    expect(v.session.radioLog[0]).not.toHaveProperty('heard');
  });

  it('back-to-back transmissions while a line is on the air: both of the player\'s lines, then the readbacks in order', () => {
    const v = silent();
    v.radio.say({ speaker: 'pilot', callsign: 'DAL4', text: 'Ground, Delta four, ready to taxi.' }, voiceNamed('Gary'));
    send(v.session, 'DAL4 taxi 27 via #7 A A9');
    send(v.session, 'DAL4 hold');
    v.clock.advanceTo(v.clock.t + 10_000);
    const aired = v.speaker.trace.map((t) => t.text);
    expect(aired).toHaveLength(3);
    expect(v.session.radioLog.map(brief)).toEqual([
      `DAL4: ${aired[0]}`,
      'YOU: DAL4 taxi 27 via #7 A A9',
      'YOU: DAL4 hold',
      `DAL4: ${aired[1]}`,
      `DAL4: ${aired[2]}`,
    ]);
  });

  it('a route drawn with the mouse (3A.2) is the player\'s line with the text it sent, as typed', () => {
    const drawn = silent();
    const draft = extendTo(drawn.session.sim.index, startDraft('DAL4', routeStartOf(drawn.session.sim, 'DAL4')), 'a9H');
    if (draft === null) throw new Error("can't draw to a9H");
    const sent = sendText(drawn.session.sim.index, draft, routeStartOf(drawn.session.sim, 'DAL4'));
    if (!sent.ok) throw new Error(sent.reason);
    send(drawn.session, sent.text);
    const typed = silent();
    send(typed.session, 'DAL4 taxi 27 via #7 A A9');
    expect(drawn.session.radioLog[0]).toMatchObject({ kind: 'player', said: sent.text });
    expect(drawn.session.radioLog[0]).toEqual(typed.session.radioLog[0]);
  });

  it('a spoken transmission (applyHeard) is the player\'s line with what was heard and what the game made of it, then the answer', () => {
    const v = silent();
    /** Key-up opens the reply, as the transmitter does (transmit.ts). */
    const speak = (heard: string | null, interpretation: Parameters<typeof applyHeard>[2]) => {
      v.radio.keyDown();
      v.radio.keyUp();
      applyHeard(v.session, heard, interpretation, v.radio.expectReply());
      v.clock.advanceTo(v.clock.t + 5000);
    };
    const parsed = parseTerse('DAL4 hold');
    if (!parsed.ok || parsed.command.type !== 'transmission' || parsed.command.callsign === null) throw new Error('not addressed');
    speak('delta four hold position', { ok: true, command: { ...parsed.command, callsign: 'DAL4' }, terse: 'DAL4 hold' });
    speak('delta four mumble', { ok: false, callsign: 'DAL4', reason: 'no instruction' });
    speak(null, { ok: false, callsign: null, reason: 'speech-to-text failed' });
    const aired = v.speaker.trace.map((t) => t.text);
    expect(aired).toHaveLength(3);
    expect(v.session.radioLog.map((e) => (e.kind === 'player' ? `YOU: ${e.said} | heard: ${e.heard}` : `${e.callsign}: ${e.text}`))).toEqual([
      'YOU: DAL4 hold | heard: delta four hold position',
      `DAL4: ${aired[0]}`,
      `YOU: ${NOT_UNDERSTOOD} | heard: delta four mumble`,
      `DAL4: ${aired[1]}`,
      `YOU: ${NOT_UNDERSTOOD} | heard: ${NOTHING_HEARD}`,
      `null: ${aired[2]}`,
    ]);
  });

  it('a spoken taxi with no destination or hold-short says so, where the event log does, and the pilot asks for one (review-fixes 2.1)', () => {
    const v = silent();
    v.radio.keyDown();
    v.radio.keyUp();
    const { lines } = applyHeard(v.session, 'delta four taxi via alpha', { ok: false, callsign: 'DAL4', reason: "expected 'hs'", missing: 'taxi-limit' }, v.radio.expectReply());
    v.clock.advanceTo(v.clock.t + 5000);
    const words = `${NOT_UNDERSTOOD}: the taxi has no destination or hold-short`;
    expect(lines.map((l) => l.text)).toEqual([`“delta four taxi via alpha” → ${words}`]);
    expect(v.session.radioLog.map(brief)).toEqual([`YOU: ${words}`, expect.stringMatching(/^DAL4: .*a destination or a hold short/)]);
  });

  it("a crossing request (R) and tower's exit priorities are to tower, not on ground's frequency: no line", () => {
    const v = silent();
    send(v.session, 'DAL4 taxi 27 via #7 A A9');
    const before = v.session.radioLog.length;
    requestCrossing(v.session, 'DAL4');
    send(v.session, 'tower exits 27');
    expect(v.session.radioLog.filter((e) => e.kind === 'player').map(brief)).toEqual(['YOU: DAL4 taxi 27 via #7 A A9']);
    expect(v.session.radioLog.slice(before).filter((e) => e.kind === 'player')).toEqual([]);
  });

  it('a line cut by pause and aired again on resume is one line in the log', () => {
    const v = silent();
    send(v.session, 'DAL4 taxi 27 via #7 A A9'); // its readback goes on the air at once
    v.clock.advanceTo(v.clock.t + 1000);
    v.radio.pause();
    v.clock.advanceTo(v.clock.t + 3000);
    v.radio.resume();
    v.clock.advanceTo(v.clock.t + 5000);
    const airings = v.speaker.trace.filter((t) => t.callsign === 'DAL4');
    expect(airings).toHaveLength(2);
    expect(airings[0]?.cut).not.toBeNull();
    expect(v.session.radioLog.map(brief)).toEqual(['YOU: DAL4 taxi 27 via #7 A A9', `DAL4: ${airings[0]?.text}`]);
  });

  it('a session opened at its first call (P.8) has that call in the log, at the opening tick', () => {
    const clock = new FakeClock();
    const radio = new Radio(silentSink(clock, () => 2000), clock);
    const speaker = createSpeaker({ airport: TEST, seed: 1, radio, replayed: () => false });
    const session = createSession(TEST, { seed: 1, radio: speaker, startAtFirstCall: true });
    expect(session.openedTick).toBeGreaterThan(0);
    expect(speaker.trace).toHaveLength(1);
    expect(session.radioLog).toEqual([
      { kind: 'pilot', tick: session.openedTick, time: formatSimTime(session.openedTick / TICK_HZ), callsign: speaker.trace[0]?.callsign, text: speaker.trace[0]?.text, clip: speaker.trace[0]?.clip },
    ]);
  });
});

describe('the log follows the selection (3A.15; Q)', () => {
  const pilot = (callsign: string | null, text: string): RadioLogEntry => ({ kind: 'pilot', tick: 0, time: '0:00', callsign, text, clip: 0 });
  const player = (callsign: string | null, said: string): RadioLogEntry => ({ kind: 'player', tick: 0, time: '0:00', callsign, said });
  const log = [pilot('DAL4', 'ready'), player('DAL4', 'DAL4 hold'), pilot('JBU12', 'pushing'), pilot(null, 'station'), player(null, 'not understood')];

  it('with none selected, every entry', () => {
    expect(filterLog(log, [])).toBe(log);
  });

  it('with some selected, only the entries whose callsign is one of them', () => {
    expect(filterLog(log, ['DAL4']).map((e) => e.callsign)).toEqual(['DAL4', 'DAL4']);
    expect(filterLog(log, ['DAL4', 'JBU12']).map((e) => e.callsign)).toEqual(['DAL4', 'DAL4', 'JBU12']);
  });

  it('says when it is filtered: "DAL4 only", "DAL4, JBU12 only"; nothing when not', () => {
    expect(filterLabel([])).toBeNull();
    expect(filterLabel(['DAL4'])).toBe('DAL4 only');
    expect(filterLabel(['DAL4', 'JBU12'])).toBe('DAL4, JBU12 only');
  });
});

describe('the event log on ?log=quiet (3A.25): what it leaves out is in the radio log', () => {
  const texts = (session: Session, text: string) => {
    const result = submit(session, text);
    if (!result.ok) throw new Error(result.error.message);
    return result.lines.map((l) => l.text);
  };

  it("a command to a pilot isn't echoed, and is in the radio log", () => {
    const text = 'DAL4 taxi 27 via #7 A A9';
    expect(texts(silent('full').session, text)).toEqual([text]);
    const quiet = silent('quiet').session;
    expect(texts(quiet, text)).toEqual([]);
    expect(quiet.radioLog.map(brief)).toContain(`YOU: ${text}`);
  });

  it("a command that isn't to a pilot is still echoed: the radio log doesn't have it", () => {
    const { session } = silent('quiet');
    send(session, 'DAL4 taxi 27 via #7 A A9');
    for (const text of ['DAL4 request-crossing', 'DAL4 tow', 'tower exits 27']) expect(texts(session, text)[0]).toBe(text);
  });

  it("a spoken command isn't echoed, understood or not, and is in the radio log", () => {
    const v = silent('quiet');
    v.radio.keyDown();
    v.radio.keyUp();
    const { lines } = applyHeard(v.session, 'delta four mumble', { ok: false, callsign: 'DAL4', reason: 'no instruction' }, v.radio.expectReply());
    expect(lines).toEqual([]);
    expect(v.session.radioLog.map(brief)).toContain(`YOU: ${NOT_UNDERSTOOD}`);
  });

  it("a pilot's call, played through, is in the radio log and not in quiet's lines", () => {
    const play = (detail: LogDetail) => {
      const v = silent(detail);
      send(v.session, 'DAL4 taxi 27 via #7 A A9');
      // Its route crosses 36, and nothing asks tower for the crossing: it stops there and says so.
      const lines: string[] = [];
      for (let i = 0; i < 2400 && v.session.sim.world.aircraft.some((a) => a.callsign === 'DAL4'); i++) {
        lines.push(...advance(v.session, 0.1).map((l) => l.text));
        v.clock.advanceTo(v.clock.t + 100);
      }
      return { lines: lines.filter((l) => l.includes('DAL4 holding short of 36')), aired: v.session.radioLog.map(brief).filter((b) => /^DAL4: Ground, .*holding short/.test(b)) };
    };
    const full = play('full');
    const quiet = play('quiet');
    expect(full.lines.length).toBeGreaterThan(0);
    expect(quiet.lines).toEqual([]);
    expect(quiet.aired.length).toBe(full.lines.length);
    expect(quiet.aired).toEqual(full.aired);
  });
});

describe("a pilot's mistake (3C.2), to the player", () => {
  it('is in the readback on the air; the record the strips show keeps what the player said, and so does a correction', () => {
    const v = silent('full', 'high');
    Object.assign(v.session.sim, { mistakes: 1 }); // every chance taken; only the hold-short can go wrong here
    const held = { holdShort: [{ kind: 'taxiway', name: 'C' }] };
    const aired = () => {
      v.clock.advanceTo(v.clock.t + 5000);
      return v.speaker.trace.at(-1)?.text;
    };
    const flown = () => v.session.sim.world.aircraft.find((a) => a.callsign === 'DAL4')?.clearance?.taxi;
    send(v.session, 'DAL4 taxi ramp T2 via #7 A hs C');
    expect(aired()).not.toMatch(/hold|short|Charlie/i);
    expect(v.session.understood.get('DAL4')?.taxi).toMatchObject(held);
    expect(flown()?.holdShort).toEqual([]);
    send(v.session, 'DAL4 neg hs C');
    expect(aired()).toMatch(/short (of )?Charlie/i);
    expect(v.session.understood.get('DAL4')?.taxi).toMatchObject(held);
    expect(flown()).toMatchObject(held);
  });
});
