import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step, TICK_HZ, type Sim, type SimEvent } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { Radio, type AudioSink, type Clip, type Clock } from '../../voice/radio.ts';
import { webAudioSink, type AudioBufferLike, type AudioContextLike, type BufferSourceLike, type PcmSource, type WebAudioSink } from './radio-audio.ts';
import { initialLog, logEvents } from './event-log.ts';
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
  /** It fetches every clip. */
  replayed(_clipId: number): boolean {
    return false;
  }
}

/** A Web Audio context that keeps each node's samples, and finishes nodes when told (2.12). */
class RecordingContext implements AudioContextLike {
  readonly currentTime = 10;
  readonly destination = {} as AudioNode;
  readonly nodes: Array<BufferSourceLike & { samples: Float32Array; done: boolean }> = [];
  createBuffer(_channels: number, length: number, sampleRate: number): AudioBufferLike & { samples: Float32Array } {
    const buffer = {
      duration: length / sampleRate,
      samples: new Float32Array(0),
      copyToChannel(source: Float32Array<ArrayBuffer>) {
        buffer.samples = Float32Array.from(source);
      },
    };
    return buffer;
  }
  createBufferSource(): BufferSourceLike {
    const node = {
      buffer: null as (AudioBufferLike & { samples?: Float32Array }) | null,
      onended: null as ((ev: Event) => unknown) | null,
      get samples() {
        return node.buffer?.samples ?? new Float32Array(0);
      },
      done: false,
      connect() {},
      start() {},
      stop() {},
    };
    this.nodes.push(node);
    return node;
  }
  /** The browser plays every started node to its end. */
  finishAll(): void {
    for (const n of this.nodes.filter((x) => !x.done)) {
      n.done = true;
      n.onended?.(new Event('ended'));
    }
  }
}

/** A voice source the test feeds by hand, keeping every request. */
function handSource() {
  const requests: Array<{ clip: Clip; onPcm: (p: Uint8Array) => void; onEnd: (e: string | null) => void }> = [];
  const source: PcmSource = (clip, onPcm, onEnd) => void requests.push({ clip, onPcm, onEnd });
  return { source, requests };
}

/** PCM16LE whose samples differ, so a replay can be compared sample for sample. */
function speech(samples: number, seed: number): Uint8Array {
  const out = new Int16Array(samples);
  for (let i = 0; i < samples; i++) out[i] = ((i * 37 + seed * 101) % 20000) - 10000;
  return new Uint8Array(out.buffer);
}

/** Every sample the nodes played, in order. */
const played = (nodes: ReadonlyArray<{ samples: Float32Array }>) => Float32Array.from(nodes.flatMap((n) => [...n.samples]));

function voiced(seed: number): { session: Session; speaker: Speaker; sink: FakeSink; clock: FakeClock; radio: Radio } {
  const clock = new FakeClock();
  const sink = new FakeSink(clock, 2000);
  const radio = new Radio(sink, clock);
  const speaker = createSpeaker({ airport: TEST, seed, radio, replayed: (id) => sink.replayed(id) });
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
/** `audio`: the radio's sink instead of the FakeSink (whose `loaded` then stays empty). */
function scene(audio?: WebAudioSink) {
  const clock = new FakeClock();
  const sink = new FakeSink(clock, 2000);
  const radioSink = audio ?? sink;
  const radio = new Radio(radioSink, clock);
  const speaker = createSpeaker({ airport: TEST, seed: 1, radio, replayed: (id) => radioSink.replayed(id) });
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
  it("puts a TEST session's own calls on the air: check-ins and clear-of-runway calls, each flight in one voice", () => {
    const v = voiced(1);
    run(v, 8 * 60);
    const texts = v.sink.loaded.map((c) => c.line.text);
    expect(texts.some((t) => /^Ground, .+, (taxiing on|on|out of the ramp on) /.test(t))).toBe(true);
    expect(texts.some((t) => /^Ground, .+, (we're )?clear (of )?(two seven|three six)/.test(t))).toBe(true);
    const voiceOf = new Map<string, string>();
    for (const c of v.sink.loaded) {
      expect(c.line.speaker).toBe('pilot');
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
    v.type('DAL4 hold');
    v.wait(3);
    expect(v.speaker.trace.map((t) => t.voice)).toEqual([line?.voice, line?.voice]);
  });

  it("T is the player asking tower: no pilot reply, and tower's answer comes later as log text only, nothing on the air", () => {
    const v = scene();
    v.type('DAL4 taxi 27 via A');
    v.wait(120);
    expect(v.aired().at(-1)).toMatch(/^\w+: Ground, Delta four, holding short of three six/);
    const before = v.speaker.trace.length;
    v.type('DAL4 request-crossing');
    expect(v.sink.loaded).toHaveLength(before);
    v.wait(15);
    expect(v.speaker.trace.slice(before)).toEqual([]);
    expect(v.sink.loaded).toHaveLength(before);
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

describe("tower's crossing answers are text only (P.12)", () => {
  const events: Array<[string, SimEvent, string]> = [
    ['crossing-approved', { type: 'crossing-approved', tick: 300, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], taxiway: 'D', holdShort: 'hDN', group: ['DAL4'] }, 'TWR: DAL4 cross 27 at D approved'],
    ['crossing-held', { type: 'crossing-held', tick: 300, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], reason: 'no room beyond the runway', group: ['DAL4'] }, 'TWR: DAL4 hold short of 27, no room beyond the runway; will call back'],
    ['crossing-unable', { type: 'crossing-unable', tick: 300, callsign: 'DAL4', reason: 'runway in use', group: ['DAL4'] }, 'TWR: DAL4 unable crossing: runway in use'],
    ['crossing-cancelled', { type: 'crossing-cancelled', tick: 300, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], reason: 'traffic on final' }, 'TWR: DAL4 crossing 27 cancelled: traffic on final'],
  ];

  it("a pilot's call in the same batch, after a crossing answer, still airs", () => {
    const v = scene();
    const holding: SimEvent = { type: 'holding-short', tick: 300, callsign: 'DAL4', node: 'aJ', holdShort: null, runways: [], target: { kind: 'taxiway', name: 'B' } };
    for (const [, event] of events) v.speaker.events([event, holding], v.sim);
    v.wait(60);
    expect(v.speaker.trace.map((t) => [t.speaker, t.text])).toEqual(Array(4).fill(['pilot', 'Ground, Delta four, holding short of Bravo.']));
  });

  for (const [name, event, logText] of events) {
    it(`${name}: its event-log line is there, and nothing goes on the radio or to the voice server`, () => {
      const v = scene();
      v.speaker.events([event], v.sim);
      v.wait(15);
      expect(v.sink.loaded).toEqual([]);
      expect(v.speaker.trace).toEqual([]);
      const log = logEvents(initialLog(), [event], { tickHz: TICK_HZ, gateLabel: (id) => id }).lines;
      expect(log.map((l) => l.text)).toEqual([logText]);
    });
  }
});

describe('say-again replays the audio already heard (2.12)', () => {
  /** The TEST scene on a Web Audio sink with a fake context and a hand-fed source. */
  function heard() {
    const ctx = new RecordingContext();
    const { source, requests } = handSource();
    const sink = webAudioSink(ctx, source, (c, e) => {
      throw new Error(`clip ${c.id} failed: ${e}`);
    });
    const v = scene(sink);
    /** Streams the latest request's audio to its end, in two chunks, and plays it through. */
    const answer = (seed: number) => {
      const r = requests.at(-1);
      if (r === undefined) throw new Error('no request to answer');
      r.onPcm(speech(2400, seed));
      r.onPcm(speech(1200, seed + 1));
      r.onEnd(null);
      ctx.finishAll();
    };
    return { ...v, ctx, requests, answer };
  }

  it('a say-again whose reply is the repeat alone plays the aired audio, sample for sample, and makes no request', () => {
    const v = heard();
    v.type('DAL4 taxi 27 via A');
    v.answer(1);
    const first = played(v.ctx.nodes);
    expect(first.length).toBe(3600);
    v.wait(1);
    v.type('DAL4 say-again');
    v.wait(1);
    expect(v.requests.map((r) => r.clip.line.text)).toEqual([v.speaker.trace[0]?.text]);
    const again = v.ctx.nodes.slice(2);
    expect(again).toHaveLength(2);
    expect(played(again)).toEqual(first);
    v.ctx.finishAll();
    v.wait(1);
    expect(v.speaker.trace.map((t) => [t.text, t.voice, t.end !== null])).toEqual([
      [v.speaker.trace[0]?.text, v.speaker.trace[0]?.voice, true],
      [v.speaker.trace[0]?.text, v.speaker.trace[0]?.voice, true],
    ]);
  });

  it('a readback that only ends with the repeat (say-again plus another instruction) fetches: its text differs', () => {
    const v = heard();
    v.type('DAL4 taxi 27 via A');
    v.answer(1);
    v.wait(1);
    v.type('DAL4 hold, say-again');
    const taxi = v.speaker.trace[0]?.text ?? '';
    const texts = v.requests.map((r) => r.clip.line.text);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toBe(taxi);
    expect(texts[1]).toMatch(/^.*holding.*, Delta four\. /i);
    expect(texts[1]?.endsWith(` ${taxi}`)).toBe(true);
    v.answer(5);
    v.wait(1);
    expect(v.speaker.trace).toHaveLength(2);
  });

  it('the trace says whether each airing was replayed or fetched; a replay cut by pause is replayed both times', () => {
    const v = heard();
    v.type('DAL4 taxi 27 via A');
    v.answer(1);
    v.wait(1);
    v.type('DAL4 say-again');
    v.wait(1);
    v.radio.pause();
    v.radio.resume();
    v.wait(1);
    v.ctx.finishAll();
    v.type('DAL4 hold');
    v.wait(1);
    v.answer(9);
    expect(v.speaker.trace.map((t) => [t.clip, t.replayed, t.end !== null, t.cut !== null])).toEqual([
      [1, false, true, false],
      [2, true, false, true],
      [2, true, true, false],
      [3, false, true, false],
    ]);
  });
});

describe('no arrival call once already handed off (P.14)', () => {
  const atHold: SimEvent = { type: 'arrived', tick: 300, callsign: 'DAL4', destination: { kind: 'runway', runwayEnd: '27', departureLine: 'line27', holdShort: 'hA9' } };
  const atEntrance: SimEvent = { type: 'arrived', tick: 300, callsign: 'JBU11', destination: { kind: 'ramp', terminal: 'T1', rampHandoff: 'rh7' } };
  const logOf = (event: SimEvent) =>
    logEvents(initialLog(), [event], { tickHz: TICK_HZ, gateLabel: (id) => id, holdLine: () => ({ runways: ['27'], taxiway: 'A' }), entranceName: () => '7' }).lines.map((l) => l.text);

  it("a departure handed to tower before its hold doesn't call holding short on the air; the log still has it", () => {
    const v = scene();
    // Cleared to 27, as a handoff to tower needs (3B.9).
    v.type('DAL4 taxi 27 via A, monitor tower');
    v.wait(10);
    const before = v.speaker.trace.length;
    v.speaker.events([atHold], v.sim);
    v.wait(15);
    expect(v.speaker.trace.slice(before)).toEqual([]);
    expect(v.sink.loaded).toHaveLength(before);
    expect(logOf(atHold)).toHaveLength(1);
  });

  it('a departure not handed off calls holding short as today', () => {
    const v = scene();
    v.speaker.events([atHold], v.sim);
    v.wait(15);
    expect(v.aired()).toEqual([expect.stringMatching(/^\w+: Ground, Delta four, holding short (of )?two seven/)]);
  });

  it("an arrival handed to ramp before its entrance doesn't call on the air; the log still has it", () => {
    const v = scene();
    // Cleared to a ramp entrance, as a handoff to ramp needs (3B.9).
    v.type('JBU11 taxi ramp T1 via #7, contact ramp');
    v.wait(10);
    const before = v.speaker.trace.length;
    v.speaker.events([atEntrance], v.sim);
    v.wait(15);
    expect(v.speaker.trace.slice(before)).toEqual([]);
    expect(v.sink.loaded).toHaveLength(before);
    expect(logOf(atEntrance)).toHaveLength(1);
  });

  it('an arrival not handed off calls at its ramp entrance as today', () => {
    const v = scene();
    v.speaker.events([atEntrance], v.sim);
    v.wait(15);
    expect(v.aired()).toEqual([expect.stringMatching(/^\w+: Ground, JetBlue eleven, at (the )?/)]);
  });

  it("a handoff to the other facility doesn't silence the call", () => {
    const v = scene();
    v.type('DAL4 monitor ramp');
    v.wait(10);
    const before = v.speaker.trace.length;
    v.speaker.events([atHold], v.sim);
    v.wait(15);
    expect(v.speaker.trace.slice(before)).toHaveLength(1);
  });
});

describe("calling a pilot drops their queued calls (P.16)", () => {
  const holding = (callsign: string): SimEvent => ({ type: 'holding-short', tick: 300, callsign, node: 'aJ', holdShort: null, runways: [], target: { kind: 'taxiway', name: 'B' } });

  it('a waiting call dropped by a typed command to its flight never asks the voice for audio (review-fixes 2.3)', () => {
    const { source, requests } = handSource();
    const sink = webAudioSink(new RecordingContext(), source, (c, e) => {
      throw new Error(`clip ${c.id} failed: ${e}`);
    });
    const v = scene(sink);
    v.type('JBU11 hold'); // its readback is on the air: no audio has come, so it doesn't end
    v.speaker.events([holding('DAL4')], v.sim); // queued behind it
    v.type('DAL4 hold');
    expect(requests.map((r) => r.clip.line.text)).toEqual([expect.stringMatching(/JetBlue eleven\.$/), expect.stringMatching(/^(?!Ground,).*Delta four\.$/)]);
  });

  it("a queued call from DAL4 is dropped when the player calls DAL4; the readback still airs, another flight's queued call stays, and the log is unchanged", () => {
    const v = scene();
    v.speaker.events([holding('JBU11')], v.sim); // airing
    v.speaker.events([holding('DAL4'), holding('BAW2')], v.sim); // queued behind it
    v.type('DAL4 hold');
    v.wait(30);
    expect(v.aired().map((t) => t.replace(/^\w+: /, ''))).toEqual([
      'Ground, JetBlue eleven, holding short of Bravo.',
      expect.stringMatching(/Delta four\.$/),
      'Ground, Speedbird two, holding short of Bravo.',
    ]);
    // The log is the event log's business: it still shows the call.
    const log = logEvents(initialLog(), [holding('DAL4')], { tickHz: TICK_HZ, gateLabel: (id) => id }).lines;
    expect(log).toHaveLength(1);
  });

  it("a call from DAL4 already airing isn't cut when the player calls DAL4", () => {
    const v = scene();
    v.speaker.events([holding('DAL4')], v.sim); // airing at once
    expect(v.speaker.trace).toHaveLength(1);
    v.type('DAL4 hold');
    v.wait(30);
    expect(v.speaker.trace.map((t) => [t.text.startsWith('Ground, Delta four'), t.cut, t.end !== null])).toEqual([
      [true, null, true],
      [false, null, true],
    ]);
  });

  it("a crossing request (R) is a call to the pilot too: DAL4's queued call is dropped", () => {
    const v = scene();
    v.speaker.events([holding('JBU11')], v.sim);
    v.speaker.events([holding('DAL4')], v.sim);
    v.type('DAL4 request-crossing');
    v.wait(30);
    expect(v.aired()).toHaveLength(1);
  });
});
