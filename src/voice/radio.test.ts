import { describe, expect, it } from 'vitest';
import type { RadioLine } from './lines.ts';
import { ANSWER_HOLD_MS, LINE_GAP_MS, MIC_GAP_MS, Radio, TURN_HOLD_MS, type AudioSink, type Clip, type Clock } from './radio.ts';
import { voiceNamed } from './voices.ts';

/** A clock that moves only when told, running due timers in order. */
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
  /** Moves to `t`, firing every timer due by then. */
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

/** Records what the radio asks of it; a clip ends when the test says so. */
class FakeSink implements AudioSink {
  readonly log: string[] = [];
  readonly clips = new Map<number, Clip>();
  playing: { id: number; ended: () => void } | null = null;
  private readonly clock: FakeClock;
  constructor(clock: FakeClock) {
    this.clock = clock;
  }
  load(clip: Clip): void {
    this.clips.set(clip.id, clip);
    this.log.push(`${this.clock.t} load ${clip.line.text}`);
  }
  play(id: number, ended: () => void): void {
    if (this.playing !== null) throw new Error(`play ${id} while ${this.playing.id} plays`);
    this.playing = { id, ended };
    this.log.push(`${this.clock.t} play ${this.clips.get(id)?.line.text}`);
  }
  stop(id: number): void {
    if (this.playing?.id !== id) throw new Error(`stop ${id}, which isn't playing`);
    this.playing = null;
    this.log.push(`${this.clock.t} stop ${this.clips.get(id)?.line.text}`);
  }
  release(id: number): void {
    this.log.push(`${this.clock.t} release ${this.clips.get(id)?.line.text}`);
  }
  /** The playing clip reaches its end at time `t`. */
  finishAt(clock: FakeClock, t: number): void {
    clock.advanceTo(t);
    const p = this.playing;
    if (p === null) throw new Error(`nothing playing at ${t}`);
    this.playing = null;
    p.ended();
  }
  /** Just the plays and stops, as "time verb text". */
  plays(): string[] {
    return this.log.filter((l) => / (play|stop) /.test(l));
  }
}

const pilot = (callsign: string, text: string): RadioLine => ({ speaker: 'pilot', callsign, text });
const GARY = voiceNamed('Gary');
const ROB = voiceNamed('Rob');

function setup() {
  const clock = new FakeClock();
  const sink = new FakeSink(clock);
  const radio = new Radio(sink, clock);
  return { clock, sink, radio };
}

describe('Radio', () => {
  it("plays one line at a time; a pilot's call waits ANSWER_HOLD_MS after another's (P.21: the controller's answer)", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('DAL4', 'Ground, Delta four, ready to taxi.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready to taxi.'), ROB);
    clock.advanceTo(3000); // the first still plays
    sink.finishAt(clock, 3000);
    clock.advanceTo(3000 + ANSWER_HOLD_MS - 1);
    expect(sink.plays()).toEqual(['0 play Ground, Delta four, ready to taxi.']);
    clock.advanceTo(3000 + ANSWER_HOLD_MS);
    expect(sink.plays()).toEqual(['0 play Ground, Delta four, ready to taxi.', `${3000 + ANSWER_HOLD_MS} play Ground, JetBlue eleven, ready to taxi.`]);
  });

  it("puts the addressed pilot's readback ahead of calls queued before it and while it's pending", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('UAL1', 'Ground, United one, ready.'), GARY); // plays at 0
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB); // queued before the transmission
    radio.keyDown();
    clock.advanceTo(1000);
    sink.finishAt(clock, 1500);
    radio.keyUp(); // at 1500: the player told DAL4 something
    const reply = radio.expectReply();
    clock.advanceTo(1800);
    radio.say(pilot('AAL2', 'Ground, American two, ready.'), GARY); // queued while the reply is pending
    clock.advanceTo(5000); // the interpreter is slow: nothing plays meanwhile
    expect(sink.plays()).toEqual(['0 play Ground, United one, ready.']);
    reply.answer(pilot('DAL4', 'Hold short Bravo, Delta four.'), ROB);
    sink.finishAt(clock, 7000);
    sink.finishAt(clock, 7000 + TURN_HOLD_MS + 2000); // after the readback, the controller's turn (P.21)
    clock.advanceTo(7000 + TURN_HOLD_MS + 2000 + ANSWER_HOLD_MS); // after a call, the controller's answer
    expect(sink.plays().map((l) => l.replace(/^\d+ play /, ''))).toEqual([
      'Ground, United one, ready.',
      'Hold short Bravo, Delta four.',
      'Ground, JetBlue eleven, ready.',
      'Ground, American two, ready.',
    ]);
    expect(sink.plays()[1]).toBe('5000 play Hold short Bravo, Delta four.');
  });

  it('plays back-to-back readbacks in the order given, once the mic has been up MIC_GAP_MS', () => {
    const { clock, sink, radio } = setup();
    radio.keyDown();
    clock.advanceTo(2000);
    radio.keyUp(); // transmission 1, to DAL4
    const first = radio.expectReply();
    clock.advanceTo(2300);
    radio.keyDown(); // rekeyed 0.3 s later while the first is still being processed: never refused
    clock.advanceTo(4000);
    radio.keyUp(); // transmission 2, to JBU11
    const second = radio.expectReply();
    second.answer(pilot('JBU11', 'Monitor tower, JetBlue eleven.'), ROB); // its answer arrives first
    clock.advanceTo(4300);
    first.answer(pilot('DAL4', 'Three one left via Alpha, Delta four.'), GARY);
    clock.advanceTo(4000 + MIC_GAP_MS - 1);
    expect(sink.plays()).toEqual([]);
    clock.advanceTo(4000 + MIC_GAP_MS);
    sink.finishAt(clock, 7000);
    clock.advanceTo(7000 + LINE_GAP_MS);
    expect(sink.plays()).toEqual([`${4000 + MIC_GAP_MS} play Three one left via Alpha, Delta four.`, `${7000 + LINE_GAP_MS} play Monitor tower, JetBlue eleven.`]);
  });

  it("lets a pilot mid-line play through when the player keys up; the next call waits TURN_HOLD_MS after release (P.21)", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('UAL1', 'Ground, United one, clear of three one right at Kilo Echo.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    clock.advanceTo(500);
    radio.keyDown(); // over the pilot
    sink.finishAt(clock, 2000); // United one plays to its end
    clock.advanceTo(2600);
    radio.keyUp();
    clock.advanceTo(2600 + TURN_HOLD_MS - 1); // the player keyed up after United's call: no answer hold
    expect(sink.log.filter((l) => / stop /.test(l))).toEqual([]);
    expect(sink.plays()).toHaveLength(1);
    clock.advanceTo(2600 + TURN_HOLD_MS);
    expect(sink.plays()[1]).toBe(`${2600 + TURN_HOLD_MS} play Ground, JetBlue eleven, ready.`);
  });

  it('stops audio at once on pause, starts nothing until resume, then replays the cut line from its start (pinned)', () => {
    const { clock, sink, radio } = setup();
    const events: string[] = [];
    radio.onEvent((e) => events.push(`${e.at} ${e.type} ${e.clip.line.text}`));
    radio.say(pilot('DAL4', 'Three one left via Alpha, Delta four.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    clock.advanceTo(1200);
    radio.pause();
    expect(sink.playing).toBeNull();
    radio.say(pilot('AAL2', 'Ground, American two, ready.'), GARY);
    clock.advanceTo(60_000); // a long pause: nothing starts
    expect(sink.plays()).toEqual(['0 play Three one left via Alpha, Delta four.', '1200 stop Three one left via Alpha, Delta four.']);
    radio.resume();
    clock.advanceTo(60_000 + LINE_GAP_MS - 1);
    expect(sink.plays()).toHaveLength(2);
    clock.advanceTo(60_000 + LINE_GAP_MS);
    sink.finishAt(clock, 63_000);
    clock.advanceTo(63_000 + ANSWER_HOLD_MS);
    expect(sink.plays().slice(2)).toEqual([`${60_000 + LINE_GAP_MS} play Three one left via Alpha, Delta four.`, `${63_000 + ANSWER_HOLD_MS} play Ground, JetBlue eleven, ready.`]);
    expect(events.slice(0, 4)).toEqual([
      '0 start Three one left via Alpha, Delta four.',
      '1200 cut Three one left via Alpha, Delta four.',
      `${60_000 + LINE_GAP_MS} start Three one left via Alpha, Delta four.`,
      '63000 end Three one left via Alpha, Delta four.',
    ]);
  });

  it("doesn't hold the frequency for a transmission with no answer", () => {
    const { clock, sink, radio } = setup();
    radio.keyDown();
    clock.advanceTo(1000);
    radio.keyUp();
    const silent = radio.expectReply(); // to a callsign not on frequency
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    clock.advanceTo(1000 + TURN_HOLD_MS + 4000); // past the turn hold (P.21): only the slot holds it
    expect(sink.plays()).toEqual([]);
    silent.none();
    expect(sink.plays()).toEqual([`${1000 + TURN_HOLD_MS + 4000} play Ground, JetBlue eleven, ready.`]);
    expect(() => silent.none()).toThrow('a reply was given twice');
  });

  it('loads a readback the moment it is answered, ahead of a waiting call, and releases each line once it has played through', () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('UAL1', 'Ground, United one, ready.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    radio.keyDown();
    radio.keyUp();
    radio.expectReply().answer(pilot('DAL4', 'Hold position, Delta four.'), GARY);
    // The readback loads at time 0, long before it plays; JetBlue's call, behind it, doesn't (review-fixes 2.3).
    const loads = () => sink.log.filter((l) => / load /.test(l));
    expect(loads()).toEqual(['0 load Ground, United one, ready.', '0 load Hold position, Delta four.']);
    sink.finishAt(clock, 2000);
    expect(sink.log.slice(-1)).toEqual(['2000 release Ground, United one, ready.']);
    clock.advanceTo(2000 + LINE_GAP_MS);
    expect(sink.plays().slice(-1)).toEqual([`${2000 + LINE_GAP_MS} play Hold position, Delta four.`]);
    sink.finishAt(clock, 4000);
    expect(loads().slice(2)).toEqual(['4000 load Ground, JetBlue eleven, ready.']);
    expect(() => radio.keyUp()).toThrow('keyUp without keyDown');
  });

  it("loads a pilot's call when it's next to air, not when it's queued (review-fixes 2.3)", () => {
    const { clock, sink, radio } = setup();
    const loads = () => sink.log.filter((l) => / load /.test(l));
    radio.say(pilot('UAL1', 'Ground, United one, ready.'), GARY); // airing at once
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    radio.say(pilot('AAL2', 'Ground, American two, ready.'), GARY);
    clock.advanceTo(1999);
    expect(loads()).toEqual(['0 load Ground, United one, ready.']);
    sink.finishAt(clock, 2000); // JetBlue's hold starts
    clock.advanceTo(2000 + ANSWER_HOLD_MS);
    expect(loads().slice(1)).toEqual(['2000 load Ground, JetBlue eleven, ready.']);
    sink.finishAt(clock, 15_000);
    clock.advanceTo(15_000 + ANSWER_HOLD_MS);
    expect(loads().slice(2)).toEqual(['15000 load Ground, American two, ready.']);
    expect(sink.plays()).toEqual(['0 play Ground, United one, ready.', `${2000 + ANSWER_HOLD_MS} play Ground, JetBlue eleven, ready.`, `${15_000 + ANSWER_HOLD_MS} play Ground, American two, ready.`]);
  });

  it("drops a speaker's queued calls (P.16): they never play, are never loaded, and others' stay", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('UAL1', 'Ground, United one, ready.'), GARY); // airing at once
    radio.say(pilot('DAL4', 'Ground, Delta four, holding short.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    radio.say(pilot('DAL4', 'Ground, Delta four, clear.'), GARY);
    radio.dropQueued('DAL4');
    sink.finishAt(clock, 2000);
    clock.advanceTo(2000 + ANSWER_HOLD_MS);
    sink.finishAt(clock, 2000 + ANSWER_HOLD_MS + 2500);
    clock.advanceTo(60000);
    expect(sink.plays()).toEqual(['0 play Ground, United one, ready.', `${2000 + ANSWER_HOLD_MS} play Ground, JetBlue eleven, ready.`]);
    expect(sink.log.filter((l) => /Delta four/.test(l))).toEqual([]); // nor released: there's nothing to release
  });

  it("releases a dropped call that was loaded, and loads the next one then, not when its hold ends (review-fixes 2.3)", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('UAL1', 'Ground, United one, ready.'), GARY); // airing at once
    radio.say(pilot('DAL4', 'Ground, Delta four, holding short.'), GARY);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    sink.finishAt(clock, 2000); // Delta's hold starts
    clock.advanceTo(5000);
    radio.dropQueued('DAL4');
    clock.advanceTo(2000 + ANSWER_HOLD_MS);
    expect(sink.log.slice(3)).toEqual([
      '2000 load Ground, Delta four, holding short.',
      '5000 release Ground, Delta four, holding short.',
      '5000 load Ground, JetBlue eleven, ready.',
      `${2000 + ANSWER_HOLD_MS} play Ground, JetBlue eleven, ready.`, // its start is unchanged
    ]);
  });

  it("doesn't cut a call already airing when its speaker's queue is dropped", () => {
    const { clock, sink, radio } = setup();
    radio.say(pilot('DAL4', 'Ground, Delta four, holding short.'), GARY); // airing at once
    radio.say(pilot('DAL4', 'Ground, Delta four, clear.'), GARY);
    radio.dropQueued('DAL4');
    expect(sink.playing).not.toBeNull();
    sink.finishAt(clock, 2000);
    clock.advanceTo(60000);
    expect(sink.plays()).toEqual(['0 play Ground, Delta four, holding short.']);
  });
});

describe('Radio: pilots wait out an exchange (P.21)', () => {
  it("holds a call queued during a readback until TURN_HOLD_MS after the readback ends: the controller's turn", () => {
    const { clock, sink, radio } = setup();
    radio.expectReply().answer(pilot('DAL4', 'Three one left via Alpha, Delta four.'), GARY); // plays at 0
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    sink.finishAt(clock, 3000);
    clock.advanceTo(3000 + TURN_HOLD_MS - 1);
    expect(sink.plays()).toEqual(['0 play Three one left via Alpha, Delta four.']);
    clock.advanceTo(3000 + TURN_HOLD_MS);
    expect(sink.plays()[1]).toBe(`${3000 + TURN_HOLD_MS} play Ground, JetBlue eleven, ready.`);
  });

  it('keeps holding it while the player keys up within TURN_HOLD_MS: the exchange goes on', () => {
    const { clock, sink, radio } = setup();
    radio.expectReply().answer(pilot('DAL4', 'Three one left via Alpha, Delta four.'), GARY); // plays at 0
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    sink.finishAt(clock, 3000);
    clock.advanceTo(4000);
    radio.keyDown(); // the player's turn, 1 s after the readback
    clock.advanceTo(5000);
    radio.keyUp();
    radio.expectReply().none(); // to a flight not on frequency: no answer, but the frequency was busy
    clock.advanceTo(5000 + TURN_HOLD_MS - 1);
    expect(sink.plays()).toEqual(['0 play Three one left via Alpha, Delta four.']);
    clock.advanceTo(5000 + TURN_HOLD_MS);
    expect(sink.plays()[1]).toBe(`${5000 + TURN_HOLD_MS} play Ground, JetBlue eleven, ready.`);
  });

  it('plays a call at once on a frequency quiet for ANSWER_HOLD_MS', () => {
    const { clock, sink, radio } = setup();
    radio.expectReply().answer(pilot('DAL4', 'Three one left via Alpha, Delta four.'), GARY); // plays at 0
    sink.finishAt(clock, 3000);
    clock.advanceTo(20_000);
    radio.say(pilot('JBU11', 'Ground, JetBlue eleven, ready.'), ROB);
    expect(sink.plays()[1]).toBe('20000 play Ground, JetBlue eleven, ready.');
  });
});
