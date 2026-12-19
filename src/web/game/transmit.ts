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
//   frequency. So speech-to-text and the interpreter each have a deadline (voice-client.ts), and a
//   throw while applying closes the slot with no reply and is logged (review-fixes 2.4).
// - An empty transcript (a silent key press) is "not understood" too, with no callsign, but isn't a
//   failure: the interpreter isn't asked, as it has nothing to read (review-fixes 2.6).
// - Timing (PRD §6.3): from the last release before the answer starts to the answer's first sample
//   out of the speakers, with the server's speech-to-text and interpreter times beside it. Two
//   measures: end to end (all of it), and the pipeline's (3D.2): the same less the time the answer
//   waited for the frequency once it was ready (behind other lines, the pilots' holds, a pause).
//   The mic's own gap after the release (MIC_GAP_MS) isn't a wait: a clear frequency has it too, so
//   on a clear frequency the two are equal. Waiting for audio after the radio starts the line is
//   the pipeline's.
// - Before any of that, `prime` sends the interpreter the session's prompt once, with nothing said, and
//   drops the answer (review-fixes 2.2): the first real request in a while is slow, and this is it, not
//   the player's first transmission. It isn't a transmission: no slot, no row, no timing.
// - The session log (2.7): one row per transmission, written once its answer is known and timed:
//   at the answer's first sample; at once when there's no reply; or, if the answer's audio never
//   came out, when its line ends.

import { listAircraft, TICK_HZ } from '../../sim/sim.ts';
import { readAnswer, readTerse, type Interpretation } from '../../voice/answer.ts';
import { liveContext, onFrequency } from '../../voice/context.ts';
import type { RadioLine } from '../../voice/lines.ts';
import { staticPrompt, terseStaticPrompt } from '../../voice/prompt.ts';
import type { InterpretTimings, JsonSchema, SttTimings } from '../../voice/protocol.ts';
import { MIC_GAP_MS, type Clip, type Radio, type Reply } from '../../voice/radio.ts';
import type { AnswerEvent, TransmissionRow } from '../../voice/session-log.ts';
import type { VoiceSpec } from '../../voice/voices.ts';
import { TRANSMISSION_SCHEMA } from '../../voice/schema.ts';
import { sttHints } from '../../voice/vocab.ts';
import { answerText, formatSimTime, type LogLine } from './event-log.ts';
import { applyHeard, type Session } from './session.ts';
import type { SttTurn, VoiceClient } from './voice-client.ts';
import { ANSWER_TYPES } from './voice.ts';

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
  /** endToEndMs less the answer's wait for the frequency (3D.2; PRD §6.3's "what's timed"). */
  pipelineMs: number;
  stt: SttTimings | null;
  interpreter: InterpretTimings | null;
}

export interface TransmitterOptions {
  session: Session;
  radio: Radio;
  server: Pick<VoiceClient, 'sttStart' | 'interpret'>;
  /** Which interpreter reads transmissions (2.10, `?interp=`): strict JSON, or terse output. */
  interp: 'json' | 'terse';
  /** Page time, ms (performance.now): the sink's first-sample times are on this clock. */
  now(): number;
  /** Each flight's last line on the air, for the interpreter's context. */
  lastLines(): ReadonlyMap<string, string>;
  /** Lines for the event log. */
  log(lines: LogLine[]): void;
  /** The session log's row for each transmission (2.7). */
  writeRow(row: TransmissionRow): void;
}

type Outcome = { heard: string | null; interpretation: Interpretation; stt: SttTimings | null; interpreter: InterpretTimings | null; error: string | null };

interface Transmission {
  /** 1, 2, …, in the order made. */
  n: number;
  releasedAt: number;
  reply: Reply;
  outcome: Outcome | null;
}

/** An applied transmission, until its row is written. */
interface Logged {
  tx: Transmission;
  outcome: Outcome;
  /** What went on the air in reply; null for none. */
  said: { line: RadioLine; voice: VoiceSpec } | null;
  /** The sim's answer: null until applyHeard returns. */
  answer: AnswerEvent[] | null;
  /** Undefined until known: null when there's no audio to time (no reply, or it never came out). */
  timing: TransmissionTiming | null | undefined;
  /** Page time, ms: the answer went to the radio. */
  answeredAt: number | null;
  /** Page time, ms: the radio last started the answer's line (again, after a cut by pause). */
  startedAt: number | null;
}

export class Transmitter {
  /** Every timed transmission so far, oldest first (2.7 writes them to the session log). */
  readonly timings: TransmissionTiming[] = [];
  private readonly options: TransmitterOptions;
  private readonly prompt: string;
  /** Strict JSON in this shape, or null for terse output. */
  private readonly schema: JsonSchema | null;
  private readonly read: (text: string, onFrequency: ReadonlySet<string>) => Interpretation;
  private readonly hints: string[];
  private talking: { turn: SttTurn; downAt: number } | null = null;
  private readonly queue: Transmission[] = [];
  private lastRelease = Number.NEGATIVE_INFINITY;
  private made = 0;
  /** An answer's line, until its first sample: whose it is. */
  private readonly answering = new Map<RadioLine, Logged>();

  constructor(options: TransmitterOptions) {
    this.options = options;
    const terse = options.interp === 'terse';
    this.prompt = (terse ? terseStaticPrompt : staticPrompt)(options.session.airport);
    this.schema = terse ? null : TRANSMISSION_SCHEMA;
    // Terse answers have their route names checked against the airport (P.9). JSON answers aren't:
    // their schema leaves names free too, but the JSON path is the older one and isn't changed here.
    const airport = options.session.airport;
    this.read = terse ? (text, onFrequency) => readTerse(text, onFrequency, airport) : readAnswer;
    this.hints = sttHints(options.session.airport);
    // An answer that ends with no first sample: its audio never came out (the sink reported why).
    options.radio.onEvent((e) => {
      const logged = this.answering.get(e.clip.line);
      if (logged === undefined) return;
      if (e.type === 'start') logged.startedAt = e.at;
      if (e.type !== 'end') return;
      this.answering.delete(e.clip.line);
      this.settle(logged, null);
    });
  }

  /**
   * Gets the interpreter ready for the first transmission (review-fixes 2.2): once, when voice
   * attaches. A request like any other to the server, so it's paid for and held to its limits.
   */
  prime(): void {
    const { server, session } = this.options;
    server.interpret({ prompt: this.prompt, context: liveContext([], session.airport), transcript: '', schema: this.schema }).catch((e: unknown) => {
      this.logInfo(`Voice: getting the interpreter ready failed: ${e instanceof Error ? e.message : String(e)}`);
    });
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
    const tx: Transmission = { n: ++this.made, releasedAt, reply: this.options.radio.expectReply(), outcome: null };
    this.queue.push(tx);
    const work = async (): Promise<Outcome> => {
      let stt: SttTimings | null = null;
      let heard: string | null = null;
      try {
        const transcript = await t.turn.end();
        stt = transcript.timings;
        heard = transcript.text;
        if (heard.trim() === '') return { heard, interpretation: { ok: false, callsign: null, reason: 'the transcript is empty' }, stt, interpreter: null, error: null };
        const answer = await server.interpret({ prompt: this.prompt, context, transcript: heard, schema: this.schema });
        return { heard, interpretation: this.read(answer.text, heardFrom), stt, interpreter: answer.timings, error: null };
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
    const logged = this.answering.get(clip.line);
    if (logged === undefined) return;
    this.answering.delete(clip.line);
    const outcome = logged.outcome;
    const timing: TransmissionTiming = {
      callsign: clip.line.callsign,
      heard: outcome.heard,
      from: this.lastRelease,
      firstSample: pageMs,
      endToEndMs: pageMs - this.lastRelease,
      pipelineMs: pageMs - this.lastRelease - frequencyWait(logged, this.lastRelease),
      stt: outcome.stt,
      interpreter: outcome.interpreter,
    };
    this.timings.push(timing);
    this.settle(logged, timing);
    const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
    const parts = [timing.stt ? `speech-to-text ${s(timing.stt.finalMs)}` : null, timing.interpreter ? `interpreter ${s(timing.interpreter.ms)}` : null].filter((p) => p !== null);
    const pipeline = timing.pipelineMs < timing.endToEndMs ? `; ${(timing.pipelineMs / 1000).toFixed(1)} s of it the pipeline` : '';
    this.logInfo(`${timing.callsign ?? 'Station calling'}: ${(timing.endToEndMs / 1000).toFixed(1)} s, release to answer${pipeline}${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`);
  }

  /** Applies the settled transmissions at the head of the queue, in order. */
  private flush(): void {
    for (let head = this.queue[0]; head?.outcome != null; head = this.queue[0]) {
      this.queue.shift();
      this.apply(head, head.outcome);
    }
  }

  /** Never throws for a fault in applying: that would leave the slot open, and those behind it unapplied (review-fixes 2.4). */
  private apply(tx: Transmission, outcome: Outcome): void {
    if (outcome.error !== null) this.logInfo(`Voice: the transmission failed: ${outcome.error}`);
    const logged: Logged = { tx, outcome, said: null, answer: null, timing: undefined, answeredAt: null, startedAt: null };
    let slotOpen = true;
    const reply: Reply = {
      answer: (line, voice) => {
        logged.said = { line, voice };
        logged.answeredAt = this.options.now();
        this.answering.set(line, logged);
        tx.reply.answer(line, voice);
        slotOpen = false;
      },
      none: () => {
        logged.timing = null;
        tx.reply.none();
        slotOpen = false;
      },
    };
    const { session } = this.options;
    try {
      const { lines, events } = applyHeard(session, outcome.heard, outcome.interpretation, reply);
      if (logged.said === null && logged.timing === undefined) throw new Error(`transmission ${tx.n}: the radio was given neither an answer nor none`);
      logged.answer = events.filter((e) => ANSWER_TYPES.has(e.type)).map((e) => ({ event: e.type, text: answerText(e, session.logContext) }));
      if (logged.timing !== undefined) this.write(logged);
      this.options.log(lines);
    } catch (e) {
      console.error(e);
      const error = e instanceof Error ? e.message : String(e);
      this.logInfo(`Voice: applying the transmission failed: ${error}`);
      if (logged.answer !== null) return; // it was applied, and its row is written or waits on its line
      logged.outcome = { ...outcome, error };
      if (slotOpen) {
        // No "say again": the command may have taken effect before the throw.
        logged.said = null;
        reply.none();
      }
      logged.answer = [];
      if (logged.timing !== undefined) this.write(logged);
    }
  }

  /** The answer is timed, or has no audio to time: writes the row once the sim's answer is known too. */
  private settle(logged: Logged, timing: TransmissionTiming | null): void {
    logged.timing = timing;
    if (logged.answer !== null) this.write(logged);
  }

  private write(logged: Logged): void {
    const { tx, outcome, said, answer } = logged;
    if (answer === null || logged.timing === undefined) throw new Error(`transmission ${tx.n}: its row was written before it was settled`);
    const i = outcome.interpretation;
    const t = logged.timing;
    this.options.writeRow({
      kind: 'transmission',
      n: tx.n,
      heard: outcome.heard,
      callsign: i.ok ? i.command.callsign : i.callsign,
      command: i.ok ? i.terse : null,
      notUnderstood: i.ok ? null : i.reason,
      answer,
      readback: said === null ? null : said.line.text,
      voice: said === null ? null : said.voice.name,
      releasedAt: tx.releasedAt,
      from: t === null ? null : t.from,
      firstSample: t === null ? null : t.firstSample,
      endToEndMs: t === null ? null : t.endToEndMs,
      pipelineMs: t === null ? null : t.pipelineMs,
      stt: outcome.stt,
      interpreter: outcome.interpreter,
      error: outcome.error,
      interp: this.options.interp,
    });
  }

  private logInfo(text: string): void {
    const tick = this.options.session.sim.world.tick;
    this.options.log([{ tick, time: formatSimTime(tick / TICK_HZ), kind: 'info', callsign: null, text }]);
  }
}

/**
 * How long a ready answer waited for the frequency before the radio started it: from when it was
 * ready, or the mic's gap after `from` ran out if later, to its start. Zero on a clear frequency.
 */
function frequencyWait(logged: Logged, from: number): number {
  const { answeredAt, startedAt } = logged;
  if (answeredAt === null || startedAt === null) throw new Error(`transmission ${logged.tx.n}: its answer's first sample came before the radio started it`);
  return Math.max(0, startedAt - Math.max(answeredAt, from + MIC_GAP_MS));
}
