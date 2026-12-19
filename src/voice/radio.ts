// The radio: one shared frequency, one speaker at a time (PRD §4.7), stopped by pause (§4.1).
// Phase 2 PLAN, 2.4. It decides when each line plays; lines.ts decides what it says, and
// voice-assign.ts in which voice. Audio goes through an injected sink, and time through an
// injected clock, so the rules are tested without a browser or real time.
//
// The rules:
// - One speaker at a time. A line starts only when nothing is playing, the player's mic is up,
//   the last line ended LINE_GAP_MS ago and the mic was released MIC_GAP_MS ago.
// - Pilots wait out an exchange (P.21): a pilot's own call waits for quiet. After a readback or the
//   mic's release, TURN_HOLD_MS: the controller's turn, to correct or go on. After another pilot's
//   call the controller hasn't answered, ANSWER_HOLD_MS. Readbacks, and a line cut by pause, aren't held.
// - The addressed pilot's readback goes ahead of new calls. Each transmission opens a reply slot
//   (expectReply); while the oldest slot is still waiting for its answer, nothing else plays.
// - Back-to-back transmissions: the mic is never refused (keyDown always works), each
//   transmission has its own slot, and replies play in slot order, whatever order their answers
//   arrive in, once the mic has been up for MIC_GAP_MS.
// - A pilot mid-line plays through when the player keys up: keyDown never stops a line.
// - Calling a pilot drops that pilot's calls still waiting (dropQueued, P.16): a line already airing finishes.
// - A pilot's call is loaded when it's next to air, not when it's queued (review-fixes 2.3): loading is
//   paid for, and a call dropped before its turn then costs nothing. Next to air is at the head of the
//   calls with nothing playing, the mic up, no reply due and no pause: when its hold starts, so the hold covers
//   the wait for its first audio. A readback is loaded as it's answered.
// - Pause stops the playing line at once and starts nothing until resume. The cut line plays
//   again from its start on resume (a cut readback carries a clearance the player needs), after
//   LINE_GAP_MS.
//
// A reply slot has no timeout; the requests behind it do (review-fixes 2.4). Whoever opens one must
// answer it, or say there's no answer (none()), every time: the browser gives up on speech-to-text
// and on the interpreter (src/web/game/voice-client.ts), and a failure is a say-again line. A slot
// left open holds the frequency, on purpose: a stuck radio is loud, and readbacks out of order would
// be quiet and wrong. A line whose audio doesn't come is the sink's to end (radio-audio.ts).

import type { RadioLine } from './lines.ts';
import type { VoiceSpec } from './voices.ts';

/** Between the end of one line and the start of the next ([Builder], PRD §4.7). */
export const LINE_GAP_MS = 500;
/**
 * After the player unkeys, before anyone answers ([Builder], PRD §4.7): long enough to rekey for a
 * back-to-back transmission, and hidden behind the interpreter's ~1.6 s when there's a readback.
 */
export const MIC_GAP_MS = 700;
/**
 * Pilots don't step into an exchange (playtest P.21). Q: "they won't call me until i've finished
 * an exchange with another aircraft". Readbacks aren't held; a pilot's own call waits:
 * - TURN_HOLD_MS after a readback ends or the mic comes up: the controller's turn, to correct it
 *   or go on. Q: "the pause after a completed exchange should be shorter (i.e. when it's allowing
 *   me to make corrections), 2-3 seconds".
 * - ANSWER_HOLD_MS after another pilot's call ends, if the controller hasn't keyed up since: time
 *   to answer it. Q: "holding for long time (10s)".
 */
export const TURN_HOLD_MS = 2_500;
export const ANSWER_HOLD_MS = 10_000;

export type TimerId = unknown;

export interface Clock {
  /** Milliseconds, on any steady clock. */
  now(): number;
  setTimer(fn: () => void, ms: number): TimerId;
  clearTimer(id: TimerId): void;
}

export interface Clip {
  id: number;
  line: RadioLine;
  voice: VoiceSpec;
}

/** Where the audio comes from and goes (src/web/game/radio-audio.ts in the browser). */
export interface AudioSink {
  /** A readback was answered, or a call is next to air: start getting its audio now. Once per clip, always before `play`. */
  load(clip: Clip): void;
  /** Play the clip from its start. `ended` is called once, when it has finished (or failed). */
  play(clipId: number, ended: () => void): void;
  /** Stop the playing clip at once; its `ended` isn't called. Its audio is kept, to play again. */
  stop(clipId: number): void;
  /** The radio is done with the clip (played through, or won't play): drop its audio. */
  release(clipId: number): void;
}

export interface RadioEvent {
  /** start: the line went on the air. end: it played through. cut: pause stopped it. */
  type: 'start' | 'end' | 'cut';
  clip: Clip;
  /** Clock time. */
  at: number;
}

/** A transmission's answer, given once. */
export interface Reply {
  /** The pilot's readback (or unable, or say-again). */
  answer(line: RadioLine, voice: VoiceSpec): void;
  /** Nothing goes on the air (a callsign not on frequency). */
  none(): void;
}

type Slot = { state: 'pending' } | { state: 'answered'; clip: Clip } | { state: 'none' };

export class Radio {
  private readonly sink: AudioSink;
  private readonly clock: Clock;
  private readonly listeners: Array<(e: RadioEvent) => void> = [];
  private nextId = 1;
  private readonly calls: Clip[] = [];
  private readonly slots: Slot[] = [];
  private playing: Clip | null = null;
  /** Cut by pause; plays first on resume. */
  private cut: Clip | null = null;
  private paused = false;
  private micDown = false;
  private lastLineEnd = Number.NEGATIVE_INFINITY;
  /** Pilots' own calls (from `say`), as opposed to readbacks. */
  private readonly callClips = new WeakSet<Clip>();
  /** Clips whose audio the sink was asked for: the rest of the queue hasn't cost anything. */
  private readonly loaded = new WeakSet<Clip>();
  /** The line that ended last was a pilot's own call (P.21: the controller's answer is due). */
  private lastEndedWasCall = false;
  private lastMicUp = Number.NEGATIVE_INFINITY;
  private timer: TimerId | null = null;

  constructor(sink: AudioSink, clock: Clock) {
    this.sink = sink;
    this.clock = clock;
  }

  onEvent(listener: (e: RadioEvent) => void): void {
    this.listeners.push(listener);
  }

  /** A pilot's or tower's own call: first in, first out, behind any reply. Loaded when it's next to air. */
  say(line: RadioLine, voice: VoiceSpec): void {
    const clip = this.clip(line, voice);
    this.callClips.add(clip);
    this.calls.push(clip);
    this.pump();
  }

  /**
   * The player called `callsign`: its own calls still waiting are dropped unplayed (P.16), and released if loaded.
   * A call already airing, or cut by pause and waiting to replay, is not: it was already on the air.
   * Readbacks (reply slots) aren't calls and stay.
   */
  dropQueued(callsign: string): void {
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const clip = this.calls[i];
      if (clip === undefined || clip.line.callsign !== callsign) continue;
      this.calls.splice(i, 1);
      if (this.loaded.has(clip)) this.sink.release(clip.id);
    }
    this.pump(); // loads the call that's next now, if it's next to air: its hold is already running
  }

  /** The player keys the mic. Never refused; a line already playing plays through. */
  keyDown(): void {
    this.micDown = true;
    this.clearTimer();
  }

  keyUp(): void {
    if (!this.micDown) throw new Error('radio: keyUp without keyDown');
    this.micDown = false;
    this.lastMicUp = this.clock.now();
    this.pump();
  }

  /** A transmission was made: its answer plays in this order, ahead of new calls. */
  expectReply(): Reply {
    const slot: { s: Slot } = { s: { state: 'pending' } };
    this.slots.push(slot.s);
    const index = () => this.slots.indexOf(slot.s);
    const settle = (next: Slot) => {
      const i = index();
      if (i < 0 || slot.s.state !== 'pending') throw new Error('radio: a reply was given twice');
      slot.s = next;
      this.slots[i] = next;
      this.pump();
    };
    return {
      answer: (line, voice) => {
        const clip = this.clip(line, voice);
        this.load(clip);
        settle({ state: 'answered', clip });
      },
      none: () => settle({ state: 'none' }),
    };
  }

  /** Stops the playing line at once; nothing starts until resume. */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.clearTimer();
    const clip = this.playing;
    if (clip !== null) {
      this.playing = null;
      this.sink.stop(clip.id);
      this.cut = clip;
      this.emit('cut', clip);
    }
  }

  /** The frequency comes back after LINE_GAP_MS; a line cut by pause plays first, from its start. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.lastLineEnd = Math.max(this.lastLineEnd, this.clock.now());
    this.pump();
  }

  private clip(line: RadioLine, voice: VoiceSpec): Clip {
    return { id: this.nextId++, line, voice };
  }

  /** Asks the sink for the clip's audio, the first time only. */
  private load(clip: Clip): void {
    if (this.loaded.has(clip)) return;
    this.loaded.add(clip);
    this.sink.load(clip);
  }

  private emit(type: RadioEvent['type'], clip: Clip): void {
    const e = { type, clip, at: this.clock.now() };
    for (const l of this.listeners) l(e);
  }

  private clearTimer(): void {
    if (this.timer !== null) this.clock.clearTimer(this.timer);
    this.timer = null;
  }

  /** The line that would play next, without taking it; null when nothing may. */
  private next(): Clip | null {
    if (this.cut !== null) return this.cut;
    while (this.slots[0]?.state === 'none') this.slots.shift();
    const head = this.slots[0];
    if (head !== undefined) return head.state === 'answered' ? head.clip : null;
    return this.calls[0] ?? null;
  }

  private take(clip: Clip): void {
    if (this.cut === clip) this.cut = null;
    else if (this.slots[0]?.state === 'answered' && this.slots[0].clip === clip) this.slots.shift();
    else if (this.calls[0] === clip) this.calls.shift();
    else throw new Error(`radio: clip ${clip.id} isn't next`);
  }

  private pump(): void {
    if (this.paused || this.micDown || this.playing !== null) return;
    const clip = this.next();
    if (clip === null) return;
    this.load(clip); // a call's hold starts here; anything else is loaded already
    const now = this.clock.now();
    // A pilot's own call waits out the exchange (P.21); a readback, or a line cut by pause, doesn't.
    const isCall = clip !== this.cut && this.calls[0] === clip;
    const readyAt = isCall
      ? this.lastEndedWasCall && this.lastLineEnd > this.lastMicUp
        ? this.lastLineEnd + ANSWER_HOLD_MS
        : Math.max(this.lastLineEnd, this.lastMicUp) + TURN_HOLD_MS
      : Math.max(this.lastLineEnd + LINE_GAP_MS, this.lastMicUp + MIC_GAP_MS);
    this.clearTimer();
    if (now < readyAt) {
      this.timer = this.clock.setTimer(() => {
        this.timer = null;
        this.pump();
      }, readyAt - now);
      return;
    }
    this.take(clip);
    this.playing = clip;
    this.emit('start', clip);
    this.sink.play(clip.id, () => this.ended(clip));
  }

  private ended(clip: Clip): void {
    if (this.playing !== clip) return; // stopped by pause: it plays again on resume
    this.playing = null;
    this.lastLineEnd = this.clock.now();
    this.lastEndedWasCall = this.callClips.has(clip);
    this.emit('end', clip);
    this.sink.release(clip.id);
    this.pump();
  }
}
