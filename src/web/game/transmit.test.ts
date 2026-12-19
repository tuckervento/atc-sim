import { afterEach, describe, expect, it, vi } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, drainEvents, removeAircraft } from '../../sim/sim.ts';
import { hashOf } from '../../sim/hash.ts';
import { parseTerse } from '../../sim/terse.ts';
import { liveContext } from '../../voice/context.ts';
import { terseStaticPrompt, staticPrompt } from '../../voice/prompt.ts';
import { TRANSMISSION_SCHEMA } from '../../voice/schema.ts';
import { MIC_GAP_MS, Radio, TURN_HOLD_MS, type AudioSink, type Clip, type Clock } from '../../voice/radio.ts';
import { PROTOCOL_VERSION, type ServerMessage } from '../../voice/protocol.ts';
import type { TransmissionRow } from '../../voice/session-log.ts';
import { VOICES, voiceNamed } from '../../voice/voices.ts';
import type { LogLine } from './event-log.ts';
import { createSession } from './session.ts';
import { Transmitter } from './transmit.ts';
import { connectVoice, INTERPRET_TIMEOUT_MS, STT_END_TIMEOUT_MS, type Answer, type InterpretRequest, type SocketLike, type SttTurn, type Transcript, type VoiceClient } from './voice-client.ts';
import { createSpeaker } from './voice.ts';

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

/** Every clip lasts `lengthMs` (2 s unless a test sets it); records when each started. */
class FakeSink implements AudioSink {
  readonly started: Array<{ at: number; clip: Clip }> = [];
  lengthMs = 2000;
  private readonly clips = new Map<number, Clip>();
  private readonly clock: FakeClock;
  constructor(clock: FakeClock) {
    this.clock = clock;
  }
  load(clip: Clip): void {
    this.clips.set(clip.id, clip);
  }
  play(id: number, ended: () => void): void {
    this.started.push({ at: this.clock.t, clip: this.clips.get(id) as Clip });
    this.clock.setTimer(ended, this.lengthMs);
  }
  stop(): void {}
  release(): void {}
}

/** The voice server, answered by hand. */
class StubServer {
  readonly turns: Array<{ hints: readonly string[]; frames: number; end: Promise<Transcript> | null; resolve: (text: string) => void; reject: (e: Error) => void; cancelled: boolean }> = [];
  readonly asked: Array<{ req: InterpretRequest; resolve: (text: string) => void; reject: (e: Error) => void }> = [];
  sttStart(hints: readonly string[]): SttTurn {
    let resolve: (text: string) => void = () => {};
    let reject: (e: Error) => void = () => {};
    const end = new Promise<Transcript>((res, rej) => {
      resolve = (text) => res({ text, timings: { connectMs: 300, readyBeforeRelease: true, finalMs: 320, audioMs: 1000, usd: 0 } });
      reject = rej;
    });
    const turn = { hints, frames: 0, end: null as Promise<Transcript> | null, resolve, reject, cancelled: false };
    this.turns.push(turn);
    return {
      push: () => void turn.frames++,
      end: () => (turn.end = end),
      cancel: () => void (turn.cancelled = true),
    };
  }
  interpret(req: InterpretRequest): Promise<Answer> {
    return new Promise((res, rej) => this.asked.push({ req, resolve: (text) => res({ text, timings: { ms: 1500, serverMs: 1400, newConnection: false, usd: 0 } }), reject: rej }));
  }
}

/** The interpreter's answer for a terse command: its JSON, as the model would give it. */
function answer(terse: string): string {
  const parsed = parseTerse(terse);
  if (!parsed.ok) throw new Error(`'${terse}' doesn't parse`);
  return JSON.stringify(parsed.command);
}

/** Lets the promises in flight settle. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

/** A TEST session with voice, DAL4 and JBU11 on ground's frequency, and nothing moving. `client`: in place of the stub server. */
function setup(interp: 'json' | 'terse' = 'json', client?: VoiceClient) {
  const clock = new FakeClock();
  const sink = new FakeSink(clock);
  const radio = new Radio(sink, clock);
  const speaker = createSpeaker({ airport: TEST, seed: 1, radio, replayed: () => false }); // the FakeSink fetches every clip
  const session = createSession(TEST, { seed: 1, radio: speaker });
  addAircraft(session.sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
  addAircraft(session.sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  drainEvents(session.sim);
  const server = new StubServer();
  const log: LogLine[] = [];
  const rows: TransmissionRow[] = [];
  const tx = new Transmitter({ session, radio, server: client ?? server, interp, now: () => clock.now(), lastLines: () => speaker.lastLines(), log: (lines) => log.push(...lines), writeRow: (row) => rows.push(row) });
  /** Holds the key from `down` to `up` (ms), with a frame of audio. */
  const transmit = (down: number, up: number) => {
    clock.advanceTo(down);
    tx.keyDown();
    tx.audio(new Uint8Array(640));
    clock.advanceTo(up);
    tx.keyUp();
  };
  return { clock, sink, radio, speaker, session, server, log, rows, tx, transmit };
}

describe('the player speaks', () => {
  it('two transmissions keyed 0.3 s apart, the second answered first: applied in the order made, read back in that order once the mic has been up 700 ms', async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    expect(v.server.turns.map((t) => [t.frames, t.end !== null])).toEqual([[1, true], [1, true]]);
    v.server.turns[1]?.resolve('jetblue eleven hold position');
    await settle();
    v.server.asked[0]?.resolve(answer('JBU11 hold'));
    await settle();
    expect(v.log).toEqual([]);
    expect(v.session.sim.world.aircraft.find((a) => a.callsign === 'JBU11')?.holdPosition).toBe(false);
    v.server.turns[0]?.resolve('delta four taxi two seven via alpha');
    await settle();
    v.server.asked[1]?.resolve(answer('DAL4 taxi 27 via A'));
    await settle();
    expect(v.log.filter((l) => l.kind === 'player').map((l) => l.text)).toEqual(['“delta four taxi two seven via alpha” → DAL4 taxi 27 via A', '“jetblue eleven hold position” → JBU11 hold']);
    expect(v.session.sim.world.aircraft.find((a) => a.callsign === 'JBU11')?.holdPosition).toBe(true);
    v.clock.advanceTo(2300 + MIC_GAP_MS - 1);
    expect(v.sink.started).toEqual([]);
    v.clock.advanceTo(10_000);
    expect(v.sink.started.map((s) => [s.at, s.clip.line.callsign])).toEqual([
      [2300 + MIC_GAP_MS, 'DAL4'],
      [2300 + MIC_GAP_MS + 2500, 'JBU11'],
    ]);
  });

  it('not understood: the named pilot says again; with no callsign, or when speech-to-text fails, "station calling Ground"; the failure is logged', async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    v.transmit(2600, 3600);
    v.server.turns[0]?.resolve('delta four taxi to the moon');
    v.server.turns[1]?.resolve('mumble');
    v.server.turns[2]?.reject(new Error('stt: no final transcript'));
    await settle();
    v.server.asked[0]?.resolve(JSON.stringify({ type: 'transmission', callsign: 'DAL4', instructions: [{ type: 'taxi-to-the-moon' }] }));
    v.server.asked[1]?.resolve('I could not tell who that was for.');
    await settle();
    expect(v.log.map((l) => `${l.kind} ${l.text}`)).toEqual([
      'player “delta four taxi to the moon” → not understood',
      'player “mumble” → not understood',
      'info Voice: the transmission failed: stt: no final transcript',
      'player (nothing heard) → not understood',
    ]);
    v.clock.advanceTo(20_000);
    const said = v.sink.started.map((s) => [s.clip.line.callsign, s.clip.line.text]);
    expect(said).toHaveLength(3);
    expect(said[0]?.[0]).toBe('DAL4');
    expect(said[0]?.[1]).toMatch(/^(Sorry, )?[Ss]ay again(,| for) Delta four\.$/);
    expect(said.slice(1)).toEqual([
      [null, 'Station calling Ground, say again.'],
      [null, 'Station calling Ground, say again.'],
    ]);
  });

  it("drops a tap and a hold the page lost focus during: no reply slot, so pilots' calls wait only out the exchange (P.21)", () => {
    const v = setup();
    v.transmit(0, 200);
    v.clock.advanceTo(500);
    v.tx.keyDown();
    v.clock.advanceTo(1500);
    v.tx.cancel();
    expect(v.tx.isTalking).toBe(false);
    expect(v.server.turns.map((t) => t.cancelled)).toEqual([true, true]);
    expect(v.server.asked).toEqual([]);
    v.radio.say({ speaker: 'pilot', callsign: 'DAL4', text: 'Ground, Delta four, test.' }, voiceNamed('Gary'));
    v.clock.advanceTo(1500 + TURN_HOLD_MS);
    expect(v.sink.started.map((s) => s.clip.line.text)).toEqual(['Ground, Delta four, test.']);
    expect(v.rows).toEqual([]);
  });

  it('times an answer from the last release before it to its first sample, back to back, and logs it with the server times', async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    v.server.turns[0]?.resolve('delta four hold position');
    v.server.turns[1]?.resolve('jetblue eleven hold position');
    await settle();
    v.server.asked[0]?.resolve(answer('DAL4 hold'));
    v.server.asked[1]?.resolve(answer('JBU11 hold'));
    await settle();
    v.clock.advanceTo(2300 + MIC_GAP_MS);
    const first = v.sink.started[0];
    if (first === undefined) throw new Error('nothing played');
    v.tx.firstSample(first.clip, 3050);
    v.tx.firstSample(first.clip, 9999);
    expect(v.tx.timings.map((t) => [t.callsign, t.heard, t.from, t.endToEndMs])).toEqual([['DAL4', 'delta four hold position', 2300, 750]]);
    expect(v.log.at(-1)?.text).toBe('DAL4: 0.8 s, release to answer (speech-to-text 0.32 s, interpreter 1.50 s)');
  });
  describe("the pipeline's time (PRD §6.3): the frequency's waits taken out", () => {
    /** Answers DAL4's transmission with a hold, at the clock's time now. */
    const answerDal4 = async (v: ReturnType<typeof setup>) => {
      v.server.turns[0]?.resolve('delta four hold position');
      await settle();
      v.server.asked[0]?.resolve(answer('DAL4 hold'));
      await settle();
    };
    const readback = (v: ReturnType<typeof setup>) => {
      const s = v.sink.started.find((x) => x.clip.line.callsign === 'DAL4');
      if (s === undefined) throw new Error("DAL4's readback never played");
      return s;
    };

    it('a reply queued behind a 3 s line measures processing only', async () => {
      const v = setup();
      v.sink.lengthMs = 3000;
      v.radio.say({ speaker: 'pilot', callsign: 'JBU11', text: 'Ground, JetBlue eleven, test.' }, voiceNamed('Gary'));
      expect(v.sink.started.map((s) => s.at)).toEqual([0]); // JBU11 is on the air 0–3000
      v.transmit(200, 1200); // the player talks over it; it plays through
      v.clock.advanceTo(2700); // 1.5 s of processing
      await answerDal4(v);
      v.clock.advanceTo(3500);
      const r = readback(v);
      expect(r.at).toBe(3000 + 500); // behind JBU11's line, then LINE_GAP_MS
      v.tx.firstSample(r.clip, r.at + 50);
      expect(v.tx.timings.map((t) => [t.endToEndMs, t.pipelineMs])).toEqual([[2350, 1550]]);
      expect(v.log.at(-1)?.text).toBe('DAL4: 2.4 s, release to answer; 1.6 s of it the pipeline (speech-to-text 0.32 s, interpreter 1.50 s)');
    });

    it('a 5 s pause is excluded', async () => {
      const v = setup();
      v.transmit(0, 1000);
      v.clock.advanceTo(2000);
      v.radio.pause();
      v.clock.advanceTo(2500); // 1.5 s of processing, answered while paused
      await answerDal4(v);
      v.clock.advanceTo(7000);
      expect(v.sink.started).toEqual([]);
      v.radio.resume();
      v.clock.advanceTo(7500);
      const r = readback(v);
      expect(r.at).toBe(7000 + 500); // the frequency comes back LINE_GAP_MS after resume
      v.tx.firstSample(r.clip, r.at + 50);
      expect(v.tx.timings.map((t) => [t.endToEndMs, t.pipelineMs])).toEqual([[6550, 1550]]);
    });

    it.each([
      ['after the mic gap', 2500, 2500],
      ['inside the mic gap: the gap is the pipeline\'s too', 1300, 1000 + MIC_GAP_MS],
    ])('on a clear frequency the two measures are equal (answered %s)', async (_, answeredAt, startsAt) => {
      const v = setup();
      v.transmit(0, 1000);
      v.clock.advanceTo(answeredAt);
      await answerDal4(v);
      v.clock.advanceTo(startsAt);
      const r = readback(v);
      expect(r.at).toBe(startsAt);
      v.tx.firstSample(r.clip, r.at + 50);
      const end = startsAt + 50 - 1000;
      expect(v.tx.timings.map((t) => [t.endToEndMs, t.pipelineMs])).toEqual([[end, end]]);
    });
  });

  it("logs one row per transmission at its answer's first sample, in the order made: what was heard, the command, the sim's answer, the readback and the times", async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    v.server.turns[0]?.resolve('delta four hold position');
    v.server.turns[1]?.resolve('jetblue eleven hold position');
    await settle();
    v.server.asked[1]?.resolve(answer('JBU11 hold'));
    v.server.asked[0]?.resolve(answer('DAL4 hold'));
    await settle();
    expect(v.rows).toEqual([]);
    v.clock.advanceTo(2300 + MIC_GAP_MS);
    const dal = v.sink.started[0]?.clip;
    if (dal === undefined) throw new Error('nothing played');
    v.tx.firstSample(dal, 3010);
    expect(v.rows).toEqual([
      {
        kind: 'transmission',
        n: 1,
        heard: 'delta four hold position',
        callsign: 'DAL4',
        command: 'DAL4 hold',
        notUnderstood: null,
        answer: [{ event: 'command-applied', text: null }],
        readback: dal.line.text,
        voice: dal.voice.name,
        releasedAt: 1000,
        from: 2300,
        firstSample: 3010,
        endToEndMs: 710,
        pipelineMs: 710,
        stt: { connectMs: 300, readyBeforeRelease: true, finalMs: 320, audioMs: 1000, usd: 0 },
        interpreter: { ms: 1500, serverMs: 1400, newConnection: false, usd: 0 },
        error: null,
        interp: 'json',
      } satisfies TransmissionRow,
    ]);
    expect(dal.line.text).toMatch(/Delta four\.$/);
    v.clock.advanceTo(2300 + MIC_GAP_MS + 2500);
    const jbu = v.sink.started[1]?.clip;
    if (jbu === undefined) throw new Error('JBU11 never played');
    v.tx.firstSample(jbu, 5520);
    // JBU11's answer waited out DAL4's 2 s readback and LINE_GAP_MS: not the pipeline's.
    expect(v.rows.map((r) => [r.n, r.callsign, r.releasedAt, r.from, r.endToEndMs, r.pipelineMs, r.readback])).toEqual([
      [1, 'DAL4', 1000, 2300, 710, 710, dal.line.text],
      [2, 'JBU11', 2300, 2300, 3220, 720, jbu.line.text],
    ]);
  });

  it("logs a transmission with no reply (not on ground's frequency) as soon as it's applied, with the sim's answer and no readback", async () => {
    const v = setup();
    // The test scripts T1's gates: the aircraft warm start parked there (3A.10) go first.
    for (const r of v.session.sim.world.ramp.aircraft.filter((x) => x.phase === 'parked')) removeAircraft(v.session.sim, r.callsign);
    addAircraft(v.session.sim, { callsign: 'BAW2', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    drainEvents(v.session.sim);
    v.transmit(0, 1000);
    v.server.turns[0]?.resolve('speedbird two hold position');
    await settle();
    v.server.asked[0]?.resolve(answer('BAW2 hold'));
    await settle();
    expect(v.rows.map(({ n, callsign, command, answer: a, readback, voice, from, firstSample, endToEndMs }) => ({ n, callsign, command, answer: a, readback, voice, from, firstSample, endToEndMs }))).toEqual([
      { n: 1, callsign: 'BAW2', command: 'BAW2 hold', answer: [{ event: 'not-on-frequency', text: "BAW2 is on ramp's frequency, not yours: no reply" }], readback: null, voice: null, from: null, firstSample: null, endToEndMs: null },
    ]);
  });

  it('logs an answer whose audio never came out when its line ends, untimed; a failed transmission keeps its error', async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.server.turns[0]?.reject(new Error('stt: no final transcript'));
    await settle();
    v.clock.advanceTo(1000 + MIC_GAP_MS);
    expect(v.sink.started.map((s) => s.clip.line.text)).toEqual(['Station calling Ground, say again.']);
    expect(v.rows).toEqual([]);
    v.clock.advanceTo(1000 + MIC_GAP_MS + 2000);
    expect(v.rows).toMatchObject([
      {
        n: 1,
        heard: null,
        callsign: null,
        command: null,
        notUnderstood: 'stt: no final transcript',
        answer: [],
        readback: 'Station calling Ground, say again.',
        from: null,
        firstSample: null,
        endToEndMs: null,
        stt: null,
        interpreter: null,
        error: 'stt: no final transcript',
      },
    ]);
    expect(v.tx.timings).toEqual([]);
  });

  it('with the terse interpreter (2.10): asks for terse output with no schema, applies and reads back a terse answer, says again for a garbled one, and logs which', async () => {
    const v = setup('terse');
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    v.server.turns[0]?.resolve('delta four taxi two seven via alpha');
    v.server.turns[1]?.resolve('jetblue eleven hold');
    await settle();
    expect(v.server.asked.map((a) => a.req.schema)).toEqual([null, null]);
    expect(v.server.asked[0]?.req.prompt).toBe(terseStaticPrompt(TEST));
    v.server.asked[0]?.resolve('DAL4 taxi 27 via A');
    v.server.asked[1]?.resolve('JBU11 hold?');
    await settle();
    expect(v.log.filter((l) => l.kind === 'player').map((l) => l.text)).toEqual(['“delta four taxi two seven via alpha” → DAL4 taxi 27 via A', '“jetblue eleven hold” → not understood']);
    v.clock.advanceTo(20_000);
    const said = v.sink.started.map((s) => [s.clip.line.callsign, s.clip.line.text]);
    expect(said.map(([cs]) => cs)).toEqual(['DAL4', 'JBU11']);
    expect(said[1]?.[1]).toMatch(/[Ss]ay again(,| for) JetBlue eleven\.$/);
    expect(v.rows.map((r) => [r.n, r.interp, r.command])).toEqual([
      [1, 'terse', 'DAL4 taxi 27 via A'],
      [2, 'terse', null],
    ]);
  });

  it('a taxi with a route and no destination or hold-short: the pilot asks for one, the log says so, and nothing is applied (review-fixes 2.1)', async () => {
    const v = setup('terse');
    const before = hashOf(v.session.sim.world);
    v.transmit(0, 1000);
    v.server.turns[0]?.resolve('delta four taxi via alpha bravo');
    await settle();
    v.server.asked[0]?.resolve('DAL4 taxi via A B');
    await settle();
    v.clock.advanceTo(10_000);
    expect(v.sink.started.map((s) => s.clip.line.callsign)).toEqual(['DAL4']);
    expect(v.sink.started[0]?.clip.line.text).toMatch(/a destination or a hold short.*, Delta four\.$/);
    expect(v.log.filter((l) => l.kind === 'player').map((l) => l.text)).toEqual(['“delta four taxi via alpha bravo” → not understood: the taxi has no destination or hold-short']);
    expect(hashOf(v.session.sim.world)).toBe(before);
  });

  it("prime (review-fixes 2.2): one interpret with the session's prompt, no flights and nothing said, before any key press; its answer is dropped", async () => {
    const v = setup('terse');
    const before = hashOf(v.session.sim.world);
    v.tx.prime();
    expect(v.server.asked.map((a) => a.req)).toEqual([{ prompt: terseStaticPrompt(TEST), context: liveContext([], TEST), transcript: '', schema: null }]);
    expect(v.server.asked[0]?.req.context).toContain('(none)');
    // Even a real command in the answer does nothing.
    v.server.asked[0]?.resolve('DAL4 hold');
    await settle();
    v.clock.advanceTo(10_000);
    expect([v.sink.started, v.log, v.rows, v.server.turns]).toEqual([[], [], [], []]);
    expect(hashOf(v.session.sim.world)).toBe(before);
    // The player's first transmission is still the first.
    v.transmit(10_000, 11_000);
    v.server.turns[0]?.resolve('jetblue eleven hold');
    await settle();
    expect(v.server.asked).toHaveLength(2);
    v.server.asked[1]?.resolve('JBU11 hold');
    await settle();
    v.clock.advanceTo(20_000);
    expect(v.sink.started.map((s) => s.clip.line.callsign)).toEqual(['JBU11']);
    expect(v.rows.map((r) => [r.n, r.command])).toEqual([[1, 'JBU11 hold']]);
  });

  it('a failed prime is one line in the log and nothing on the air, and the next transmission works (review-fixes 2.2)', async () => {
    const v = setup('terse');
    v.tx.prime();
    v.server.asked[0]?.reject(new Error('interpret: spend cap'));
    await settle();
    v.clock.advanceTo(5000);
    expect(v.log.map((l) => `${l.kind} ${l.text}`)).toEqual(['info Voice: getting the interpreter ready failed: interpret: spend cap']);
    expect(v.sink.started).toEqual([]);
    v.transmit(5000, 6000);
    v.server.turns[0]?.resolve('jetblue eleven hold');
    await settle();
    v.server.asked[1]?.resolve('JBU11 hold');
    await settle();
    v.clock.advanceTo(15_000);
    expect(v.sink.started.map((s) => s.clip.line.callsign)).toEqual(['JBU11']);
  });

  it.each([
    ['empty', ''],
    ['only spaces', '  '],
  ])('a transcript that is %s (review-fixes 2.6): "station calling Ground" with no interpret asked for, logged as not understood and not as a failure', async (_, text) => {
    const v = setup('terse');
    v.transmit(0, 1000);
    v.server.turns[0]?.resolve(text);
    await settle();
    expect(v.server.asked).toEqual([]);
    expect(v.log.map((l) => `${l.kind} ${l.text}`)).toEqual([`player “${text}” → not understood`]);
    v.clock.advanceTo(1000 + MIC_GAP_MS);
    expect(v.sink.started.map((s) => [s.at, s.clip.line.text])).toEqual([[1000 + MIC_GAP_MS, 'Station calling Ground, say again.']]);
    const clip = v.sink.started[0]?.clip;
    if (clip === undefined) throw new Error('nothing played');
    v.tx.firstSample(clip, 1000 + MIC_GAP_MS + 50);
    expect(v.rows).toMatchObject([
      { n: 1, heard: text, callsign: null, command: null, notUnderstood: 'the transcript is empty', answer: [], readback: 'Station calling Ground, say again.', stt: { finalMs: 320 }, interpreter: null, error: null },
    ]);
  });

  it('a throw while applying a transmission (review-fixes 2.4): said in the log, its slot closed, one row with the error; the one behind it and later calls go on', async () => {
    const v = setup('terse');
    const bug = new Error('no voice for DAL4');
    vi.spyOn(v.speaker, 'transmission').mockImplementationOnce(() => {
      throw bug;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    v.transmit(0, 1000);
    v.transmit(1300, 2300);
    v.server.turns[0]?.resolve('delta four hold');
    v.server.turns[1]?.resolve('jetblue eleven hold');
    await settle();
    v.server.asked[1]?.resolve('JBU11 hold');
    v.server.asked[0]?.resolve('DAL4 hold');
    await settle();
    expect(consoleError.mock.calls).toEqual([[bug]]);
    consoleError.mockRestore();
    expect(v.log.filter((l) => l.kind === 'info').map((l) => l.text)).toEqual(['Voice: applying the transmission failed: no voice for DAL4']);
    expect(v.session.sim.world.aircraft.find((a) => a.callsign === 'JBU11')?.holdPosition).toBe(true);
    v.radio.say({ speaker: 'pilot', callsign: 'DAL4', text: 'Ground, Delta four, test.' }, voiceNamed('Gary'));
    v.clock.advanceTo(20_000);
    expect(v.sink.started.map((s) => s.clip.line.text)).toEqual([expect.stringMatching(/JetBlue eleven\.$/), 'Ground, Delta four, test.']);
    expect(v.rows.map((r) => [r.n, r.heard, r.command, r.answer.length, r.readback, r.firstSample, r.error])).toEqual([
      [1, 'delta four hold', 'DAL4 hold', 0, null, null, 'no voice for DAL4'],
      [2, 'jetblue eleven hold', 'JBU11 hold', 1, v.sink.started[0]?.clip.line.text, null, null],
    ]);
  });

  it('with the json interpreter, the default: the strict schema and the JSON prompt, logged as json', async () => {
    const v = setup();
    v.transmit(0, 1000);
    v.server.turns[0]?.resolve('jetblue eleven hold position');
    await settle();
    expect(v.server.asked[0]?.req).toMatchObject({ schema: TRANSMISSION_SCHEMA, prompt: staticPrompt(TEST) });
    v.server.asked[0]?.resolve(answer('JBU11 hold'));
    await settle();
    v.clock.advanceTo(10_000);
    expect(v.rows.map((r) => r.interp)).toEqual(['json']);
  });
});

describe("a voice server that stops answering (review-fixes 2.4): the real client on a socket that's only answered by hand", () => {
  afterEach(() => void vi.useRealTimers());

  async function quietServer() {
    vi.useFakeTimers();
    const socket: SocketLike = { binaryType: 'blob', onopen: null, onmessage: null, onclose: null, onerror: null, send: () => {}, close: () => {} };
    const says = (m: ServerMessage) => socket.onmessage?.({ data: JSON.stringify(m) } as MessageEvent);
    const connecting = connectVoice(socket);
    says({ type: 'hello', voices: VOICES.map((x) => x.name), protocol: PROTOCOL_VERSION, hashes: null });
    const v = setup('terse', await connecting);
    /** Time passes for the radio's clock and the client's timers alike. */
    const wait = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      v.clock.advanceTo(v.clock.t + ms);
    };
    const hears = (id: number, text: string) => says({ type: 'transcript', id, text, timings: { connectMs: 300, readyBeforeRelease: true, finalMs: 320, audioMs: 1000, usd: 0 } });
    const answers = (id: number, text: string) => says({ type: 'answer', id, text, timings: { ms: 1500, serverMs: 1400, newConnection: false, usd: 0 } });
    const aired = () => v.sink.started.map((s) => s.clip.line.text);
    /** JBU11 told to hold, from now, as turn `id` and the interpret after it: heard, applied and read back. */
    const nextWorks = async (id: number) => {
      const before = aired().length;
      v.transmit(v.clock.t, v.clock.t + 1000);
      hears(id, 'jetblue eleven hold');
      await wait(0);
      answers(id + 1, 'JBU11 hold');
      await wait(5000);
      expect(v.session.sim.world.aircraft.find((a) => a.callsign === 'JBU11')?.holdPosition).toBe(true);
      expect(aired().slice(before)).toEqual([expect.stringMatching(/JetBlue eleven\.$/)]);
    };
    return { v, wait, hears, aired, nextWorks };
  }

  it('an interpreter that never answers: "say again" at its deadline, and the next transmission goes through', async () => {
    const { v, wait, hears, aired, nextWorks } = await quietServer();
    v.transmit(0, 1000);
    hears(1, 'delta four hold position');
    await wait(INTERPRET_TIMEOUT_MS - 1);
    expect(aired()).toEqual([]);
    await wait(1);
    expect(aired()).toEqual(['Station calling Ground, say again.']);
    expect(v.log.map((l) => l.text)).toEqual(['Voice: the transmission failed: interpret: no answer in 16 s', '“delta four hold position” → not understood']);
    await wait(5000);
    await nextWorks(3);
  });

  it('a transcript that never comes: the same, at its own deadline', async () => {
    const { v, wait, aired, nextWorks } = await quietServer();
    v.transmit(0, 1000);
    await wait(STT_END_TIMEOUT_MS - 1);
    expect(aired()).toEqual([]);
    await wait(1);
    expect(aired()).toEqual(['Station calling Ground, say again.']);
    expect(v.log.map((l) => l.text)).toEqual(['Voice: the transmission failed: stt: no transcript in 6 s', '(nothing heard) → not understood']);
    await wait(5000);
    await nextWorks(2);
  });
});
