// The player speaks (Phase 2 PLAN, 2.6): one push-to-talk transmission at a time from key-down
// to the pilot's answer. No DOM: the mic's frames, the server and the clock are passed in.
//
// - Key-down keys the radio's mic (radio.ts) and opens a speech-to-text turn; the mic's frames
//   stream into it.
// - Key-up, after a hold of MIN_HOLD_MS or more, opens the transmission's reply slot at once, so
//   pilots' new calls wait behind its answer, and takes the interpreter's live context as the
//   airport is now. Then: the final transcript, the interpreter, readAnswer (src/voice/). A
//   shorter hold is a tap and is dropped.
// - Transmissions are applied in the order they were made: one whose answer comes back first
//   waits for those before it. Applying goes through the session (applyHeard), like the console.
// - A failure on the way (speech-to-text, the interpreter, the spend cap) is "not understood",
//   with no callsign, and is logged. Every slot gets its answer: an unanswered one would hold the
//   frequency.
// - Timing (PRD §6.3): from the last release before the answer starts to the answer's first sample
//   out of the speakers, with the server's speech-to-text and interpreter times beside it.

import { listAircraft, TICK_HZ } from '../../sim/sim.ts';
import { readAnswer, type Interpretation } from '../../voice/answer.ts';
import { liveContext, onFrequency } from '../../voice/context.ts';
import type { RadioLine } from '../../voice/lines.ts';
import { staticPrompt } from '../../voice/prompt.ts';
import type { InterpretTimings, SttTimings } from '../../voice/protocol.ts';
import type { Clip, Radio, Reply } from '../../voice/radio.ts';
import { TRANSMISSION_SCHEMA } from '../../voice/schema.ts';
import { sttHints } from '../../voice/vocab.ts';
import { formatSimTime, type LogLine } from './event-log.ts';
import { applyHeard, type Session } from './session.ts';
import type { SttTurn, VoiceClient } from './voice-client.ts';

/** A shorter hold is a tap, not a transmission (the spike's MIN_HOLD_MS). */
export const MIN_HOLD_MS = 300;

export interface TransmissionTiming {
  callsign: string | null;
  heard: string | null;
  /** Page time, ms: the release this transmission's clock started at (the last before its answer). */
  from: number;
  /** Page time, ms: the answer's first sample out. */
  firstSample: number;
  endToEndMs: number;
  stt: SttTimings | null;
  interpreter: InterpretTimings | null;
}

export interface TransmitterOptions {
  session: Session;
  radio: Radio;
  server: Pick<VoiceClient, 'sttStart' | 'interpret'>;
  /** Page time, ms (performance.now): the sink's first-sample times are on this clock. */
  now(): number;
  /** Each flight's last line on the air, for the interpreter's context. */
  lastLines(): ReadonlyMap<string, string>;
  /** Lines for the event log. */
  log(lines: LogLine[]): void;
}

type Outcome = { heard: string | null; interpretation: Interpretation; stt: SttTimings | null; interpreter: InterpretTimings | null; error: string | null };

interface Transmission {
  reply: Reply;
  outcome: Outcome | null;
}

export class Transmitter {
  /** Every timed transmission so far, oldest first (2.7 writes them to the session log). */
  readonly timings: TransmissionTiming[] = [];
  private readonly options: TransmitterOptions;
  private readonly prompt: string;
  private readonly hints: string[];
  private talking: { turn: SttTurn; downAt: number } | null = null;
  private readonly queue: Transmission[] = [];
  private lastRelease = Number.NEGATIVE_INFINITY;
  /** An answer's line, until its first sample: whose it is. */
  private readonly answering = new Map<RadioLine, Outcome>();

  constructor(options: TransmitterOptions) {
    this.options = options;
    this.prompt = staticPrompt(options.session.airport);
    this.hints = sttHints(options.session.airport);
  }

  get isTalking(): boolean {
    return this.talking !== null;
  }

  keyDown(): void {
    if (this.talking !== null) return;
    this.options.radio.keyDown();
    this.talking = { turn: this.options.server.sttStart(this.hints), downAt: this.options.now() };
  }

  /** Mic audio while the key is down: PCM16LE mono, 16 kHz. Audio after release is dropped. */
  audio(pcm: Uint8Array): void {
    this.talking?.turn.push(pcm);
  }

  /** `releasedAt`: when the key came up, if before now (the mic sends its last frame after it). */
  keyUp(releasedAt: number = this.options.now()): void {
    const t = this.talking;
    if (t === null) return;
    this.talking = null;
    this.options.radio.keyUp();
    if (releasedAt - t.downAt < MIN_HOLD_MS) {
      t.turn.cancel();
      return;
    }
    this.lastRelease = releasedAt;
    const { session, server } = this.options;
    const views = listAircraft(session.sim);
    const context = liveContext(views, session.airport, this.options.lastLines());
    const heardFrom = onFrequency(views);
    const tx: Transmission = { reply: this.options.radio.expectReply(), outcome: null };
    this.queue.push(tx);
    const work = async (): Promise<Outcome> => {
      let stt: SttTimings | null = null;
      let heard: string | null = null;
      try {
        const transcript = await t.turn.end();
        stt = transcript.timings;
        heard = transcript.text;
        const answer = await server.interpret({ prompt: this.prompt, context, transcript: heard, schema: TRANSMISSION_SCHEMA });
        return { heard, interpretation: readAnswer(answer.text, heardFrom), stt, interpreter: answer.timings, error: null };
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        return { heard, interpretation: { ok: false, callsign: null, reason: error }, stt, interpreter: null, error };
      }
    };
    void work().then((outcome) => {
      tx.outcome = outcome;
      this.flush();
    });
  }

  /** The key's release never came (the page lost focus): the transmission is dropped. */
  cancel(): void {
    const t = this.talking;
    if (t === null) return;
    this.talking = null;
    this.options.radio.keyUp();
    t.turn.cancel();
  }

  /** The sink's onFirstSample: times the answer it belongs to, once. */
  firstSample(clip: Clip, pageMs: number): void {
    const outcome = this.answering.get(clip.line);
    if (outcome === undefined) return;
    this.answering.delete(clip.line);
    const timing: TransmissionTiming = {
      callsign: clip.line.callsign,
      heard: outcome.heard,
      from: this.lastRelease,
      firstSample: pageMs,
      endToEndMs: pageMs - this.lastRelease,
      stt: outcome.stt,
      interpreter: outcome.interpreter,
    };
    this.timings.push(timing);
    const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
    const parts = [timing.stt ? `speech-to-text ${s(timing.stt.finalMs)}` : null, timing.interpreter ? `interpreter ${s(timing.interpreter.ms)}` : null].filter((p) => p !== null);
    this.logInfo(`${timing.callsign ?? 'Station calling'}: ${(timing.endToEndMs / 1000).toFixed(1)} s, release to answer${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`);
  }

  /** Applies the settled transmissions at the head of the queue, in order. */
  private flush(): void {
    for (let head = this.queue[0]; head?.outcome != null; head = this.queue[0]) {
      this.queue.shift();
      const outcome = head.outcome;
      if (outcome.error !== null) this.logInfo(`Voice: the transmission failed: ${outcome.error}`);
      const reply: Reply = {
        answer: (line, voice) => {
          this.answering.set(line, outcome);
          head.reply.answer(line, voice);
        },
        none: () => head.reply.none(),
      };
      this.options.log(applyHeard(this.options.session, outcome.heard, outcome.interpretation, reply));
    }
  }

  private logInfo(text: string): void {
    const tick = this.options.session.sim.world.tick;
    this.options.log([{ tick, time: formatSimTime(tick / TICK_HZ), kind: 'info', callsign: null, text }]);
  }
}
