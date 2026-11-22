import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step, TICK_HZ, type Sim } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { Radio, type AudioSink, type Clip, type Clock } from '../../voice/radio.ts';
import { TOWER_VOICE } from '../../voice/voice-assign.ts';
import { advance, createSession, type Session } from './session.ts';
import { createSpeaker, type TraceEntry, type Speaker } from './voice.ts';

const TEST = loadAirport(testAirport);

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

/** Every clip lasts `lineMs` on the fake clock. */
class FakeSink implements AudioSink {
  readonly loaded: Clip[] = [];
  private readonly clock: FakeClock;
  private readonly lineMs: number;
  constructor(clock: FakeClock, lineMs: number) {
    this.clock = clock;
    this.lineMs = lineMs;
  }
  load(clip: Clip): void {
    this.loaded.push(clip);
  }
  play(_id: number, ended: () => void): void {
    this.clock.setTimer(ended, this.lineMs);
  }
  stop(): void {}
  release(): void {}
}

function voiced(seed: number): { session: Session; speaker: Speaker; sink: FakeSink; clock: FakeClock; radio: Radio } {
  const clock = new FakeClock();
  const sink = new FakeSink(clock, 2000);
  const radio = new Radio(sink, clock);
  const speaker = createSpeaker({ airport: TEST, seed, radio });
  const session = createSession(TEST, { seed, radio: speaker });
  return { session, speaker, sink, clock, radio };
}

/** `simSeconds` at 1×, in 0.1 s frames, with the radio's clock kept in step. */
function run(v: { session: Session; clock: FakeClock }, simSeconds: number): void {
  for (let i = 0; i < simSeconds * 10; i++) {
    advance(v.session, 0.1);
    v.clock.advanceTo(v.clock.t + 100);
  }
}

/** A bare TEST sim, no traffic: DAL4 and JBU11 on ground's frequency, BAW2 at a gate (ramp's). */
function scene() {
  const clock = new FakeClock();
  const sink = new FakeSink(clock, 2000);
  const radio = new Radio(sink, clock);
  const speaker = createSpeaker({ airport: TEST, seed: 1, radio });
  const sim = createSim(indexAirport(TEST), { seed: 1 });
  addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
  addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  addAircraft(sim, { callsign: 'BAW2', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
  drainEvents(sim);
  /** What the console's Enter does: apply, then the radio hears the answer. */
  const type = (text: string) => {
    const parsed = parseTerse(text);
    if (!parsed.ok) throw new Error(`'${text}' doesn't parse: ${parsed.error.message}`);
    applyCommand(sim, parsed.command);
    speaker.transmission(drainEvents(sim), sim);
  };
  /** `seconds` of sim and radio time, a tick at a time. */
  const wait = (seconds: number) => {
    for (let i = 0; i < seconds * TICK_HZ; i++) {
      step(sim, 1);
      speaker.events(drainEvents(sim), sim);
      clock.advanceTo(clock.t + 1000 / TICK_HZ);
    }
  };
  const aired = () => speaker.trace.map((t) => `${t.voice}: ${t.text}`);
  return { sim, speaker, sink, clock, radio, type, wait, aired };
}

describe('the sim speaks', () => {
  it("puts a TEST session's own calls on the air: check-ins and clear-of-runway calls, each flight in one voice, never tower's", () => {
    const v = voiced(1);
    run(v, 8 * 60);
    const texts = v.sink.loaded.map((c) => c.line.text);
    expect(texts.some((t) => /^Ground, .+, (taxiing on|on|out of the ramp on) /.test(t))).toBe(true);
    expect(texts.some((t) => /^Ground, .+, (we're )?clear (of )?(two seven|three six)/.test(t))).toBe(true);
    const voiceOf = new Map<string, string>();
    for (const c of v.sink.loaded) {
      expect(c.line.speaker).toBe('pilot');
      expect(c.voice).not.toBe(TOWER_VOICE);
      const cs = c.line.callsign ?? '';
      expect(voiceOf.get(cs) ?? c.voice.name, cs).toBe(c.voice.name);
      voiceOf.set(cs, c.voice.name);
    }
    expect(voiceOf.size).toBeGreaterThanOrEqual(2);
  });

  it('reads back a typed taxi: its pilot, callsign last, in the voice that pilot keeps', () => {
    const v = scene();
    v.type('DAL4 taxi 27 via A');
    v.wait(3);
    expect(v.speaker.trace).toHaveLength(1);
    const [line] = v.speaker.trace;
    expect(line?.speaker).toBe('pilot');
    expect(line?.callsign).toBe('DAL4');
    expect(line?.text).toMatch(/Alpha.*Delta four\.$/);
    expect(line?.voice).not.toBe(TOWER_VOICE.name);
    v.type('DAL4 hold');
    v.wait(3);
    expect(v.speaker.trace.map((t) => t.voice)).toEqual([line?.voice, line?.voice]);
  });

  it("T is the player asking tower: no pilot reply, and tower's answer comes later in tower's voice", () => {
    const v = scene();
    v.type('DAL4 taxi 27 via A');
    v.wait(120);
    expect(v.aired().at(-1)).toMatch(/^\w+: Ground, Delta four, holding short of three six/);
    const before = v.speaker.trace.length;
    v.type('DAL4 request-crossing');
    expect(v.sink.loaded).toHaveLength(before);
    v.wait(15);
    const tower = v.speaker.trace.slice(before);
    expect(tower.map((t) => [t.speaker, t.voice])).toEqual([['tower', TOWER_VOICE.name]]);
    expect(tower[0]?.text).toMatch(/^Delta four, cross(ing)? three six/);
  });

  it('say-again: the pilot repeats their last line on the air, in the same voice; with none yet, "go ahead"', () => {
    const v = scene();
    v.type('DAL4 taxi 27 via A');
    v.wait(3);
    v.type('DAL4 say-again');
    v.wait(3);
    const [taxi, again] = v.aired();
    expect(again).toBe(taxi);
    v.type('JBU11 say-again');
    v.wait(3);
    expect(v.speaker.trace.at(-1)?.text).toBe('Ground, JetBlue eleven, go ahead.');
  });

  it("not on ground's frequency: nothing on the air, and the frequency isn't held", () => {
    const v = scene();
    v.type('BAW2 taxi 27 via A');
    v.wait(3);
    expect(v.sink.loaded).toEqual([]);
    v.type('DAL4 hold');
    v.wait(3);
    expect(v.speaker.trace.map((t) => t.callsign)).toEqual(['DAL4']);
  });

  it('no such aircraft: "station calling Ground" in a pilot voice; "? say-again": the last caller repeats their call, and with no caller, nothing', () => {
    const v = scene();
    v.type('? say-again');
    v.type('UAL9 hold');
    v.wait(3);
    expect(v.speaker.trace.map((t) => [t.speaker, t.callsign, t.text])).toEqual([['pilot', null, 'Station calling Ground, say again.']]);
    expect(v.speaker.trace[0]?.voice).not.toBe(TOWER_VOICE.name);
    v.type('DAL4 taxi 27 via A');
    v.wait(120);
    const call = v.aired().at(-1);
    expect(call).toMatch(/: Ground, Delta four, holding short/);
    v.type('JBU11 hold');
    v.type('? say-again');
    v.wait(6);
    expect(v.aired().at(-1)).toBe(call);
  });

  it("partly unable: one line, the readback of what applied and then the unable, in the pilot's voice", () => {
    const v = scene();
    v.type('DAL4 hold, taxi 27 via QQ');
    v.wait(3);
    expect(v.speaker.trace.map((t) => t.callsign)).toEqual(['DAL4']);
    // Seed 1's wording, pinned (DAL4 is chatty).
    expect(v.speaker.trace[0]?.text).toBe('Holding position, Delta four. Unable that route, say again the route, Delta four.');
  });
  it('tells onAired of each airing once it ends or is cut: a line cut by pause and replayed is two', () => {
    const v = scene();
    const aired: TraceEntry[] = [];
    v.speaker.onAired((e) => aired.push({ ...e }));
    v.type('DAL4 hold');
    v.clock.advanceTo(v.clock.t + 1000);
    expect(v.speaker.trace).toHaveLength(1);
    expect(aired).toEqual([]);
    v.radio.pause();
    v.clock.advanceTo(v.clock.t + 5000);
    v.radio.resume();
    v.clock.advanceTo(v.clock.t + 5000);
    expect(aired.map((e) => [e.clip, e.text, e.end === null, e.cut === null])).toEqual([
      [1, v.speaker.trace[0]?.text, true, false],
      [1, v.speaker.trace[0]?.text, false, true],
    ]);
    expect(aired).toEqual(v.speaker.trace);
  });
});
