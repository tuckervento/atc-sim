// The sim speaks (Phase 2 PLAN, 2.5): the session's events become radio lines (src/voice/lines.ts),
// in each flight's voice (voice-assign.ts), on the one frequency (radio.ts). No DOM and no network:
// the radio's sink is where the audio goes (voice-setup.ts in the browser, a fake in tests).
//
// - Calls: a frame's events that eventLine gives a line for go on the air in turn: pilots'
//   check-ins, clear-of-runway and holding-short calls. Each waits for quiet on the frequency:
//   2.5 s after a readback or the mic, 10 s after an unanswered call (radio.ts, P.21). The event
//   log shows it at once. Tower never speaks: its crossing answers are text in the event log only
//   (P.12).
// - Answers: a typed command opens one reply, ahead of any call (radio.ts), and drops the addressed
//   flight's calls still waiting (P.16):
//   - what applied is read back, followed by any unable or "left or right", as one line
//   - say-again: the pilot repeats the last line they had on the air
//   - "? say-again" (no callsign): whoever called last repeats their call; nothing if no one has
//   - not on ground's frequency: nothing
//   - no such aircraft: "station calling Ground, say again", in a pilot voice drawn for it
//   - a crossing request (R) is the player asking tower: no reply, and tower's answer later is log text only
//   - a tug (T, 3A.8) is no radio call: no reply; the tug's events are log text only
// - Spoken transmissions (2.6) answer into the reply opened at key-up, the same way; one the game
//   couldn't work out gets the pilot's "say again", or "station calling Ground" with no callsign.
//   A taxi with a route and no destination or hold-short gets the pilot asking for one (review-fixes 2.1).
// - Voices: a flight keeps the voice it gets on its first line, chosen unlike its 4 nearest
//   neighbours on ground's frequency.
// - The trace: every airing of a line, with its clock times, for the dev page to show; and, as
//   each airing ends or is cut, for the session log (2.7). Each says whether its audio was a line
//   already heard, replayed by the sink (2.12, radio-audio.ts), or fetched.

import type { Airport } from '../../airport/types.ts';
import { isAircraftType, type AircraftTypeCode } from '../../sim/aircraft-types.ts';
import type { AddressedTransmission, Instruction } from '../../sim/commands.ts';
import { listAircraft, type AircraftView, type Sim, type SimEvent } from '../../sim/sim.ts';
import { callsignSpoken } from '../../voice/callsigns.ts';
import { eventLine, missingLimitLine, readback, sayAgainLine, stationCallingLine, styleFor, type LineContext, type RadioLine } from '../../voice/lines.ts';
import { radioNames } from '../../voice/names.ts';
import type { Radio, Reply } from '../../voice/radio.ts';
import { pick, seededRng } from '../../voice/rng.ts';
import { PILOT_VOICES, VoiceAssigner } from '../../voice/voice-assign.ts';
import type { VoiceSpec } from '../../voice/voices.ts';
import type { SessionRadio } from './session.ts';
import { SESSION_START_MIN, timeOfDay } from './time-of-day.ts';

/** How many neighbours a new flight's voice should differ from (6 pilot voices, Daniel's among them since P.12: 5 others). */
export const NEARBY_COUNT = 5;

/** One airing of a line: a line cut by pause and replayed is two entries. */
export interface TraceEntry {
  clip: number;
  speaker: RadioLine['speaker'];
  callsign: string | null;
  voice: string;
  text: string;
  /** Radio clock times, ms. `end`: played through; `cut`: stopped by pause. Both null while on the air. */
  start: number;
  end: number | null;
  cut: number | null;
  /** Its audio was a line already heard, kept by the sink (2.12): no request, so no spend. */
  replayed: boolean;
}

export interface Speaker extends SessionRadio {
  readonly trace: readonly TraceEntry[];
  /** Called with each trace entry as its airing starts (the radio log, 3A.7: SessionRadio's onAir). */
  onAir(listener: (entry: TraceEntry) => void): void;
  /** Each pilot's last line on the air, by callsign: the interpreter's context (2.6). */
  lastLines(): ReadonlyMap<string, string>;
  /** Called with each trace entry once its airing has ended or been cut (the session log's line rows). */
  onAired(listener: (entry: TraceEntry) => void): void;
}

/** The events applyCommand emits: a command's answer. Everything else comes from the sim's ticks. */
export const ANSWER_TYPES: ReadonlySet<SimEvent['type']> = new Set(['command-applied', 'unable', 'ambiguous', 'not-on-frequency', 'unknown-callsign', 'say-again-callsign']);

/** `replayed`: whether the radio's sink plays a loaded clip from a line already heard (WebAudioSink's). */
export function createSpeaker(options: { airport: Airport; seed: number; radio: Radio; replayed: (clipId: number) => boolean }): Speaker {
  const { airport, seed, radio, replayed } = options;
  const rng = seededRng(seed);
  const voices = new VoiceAssigner(seededRng(seed + 1));
  /** Aircraft types as last seen: a line can name a flight in the batch it left the sim. */
  const types = new Map<string, AircraftTypeCode>();
  let views: AircraftView[] = [];
  const ctx: LineContext = {
    names: radioNames(airport),
    spokenCallsign(callsign) {
      const type = types.get(callsign);
      if (type === undefined) throw new Error(`radio: no aircraft ${callsign} to say the callsign of`);
      return callsignSpoken(callsign, type);
    },
    style: (callsign) => styleFor(callsign, seed),
    // The session's time of day: fixed for now, so read here, not from the session made after (time-of-day.ts).
    timeOfDay: (tick) => timeOfDay(SESSION_START_MIN, tick),
    rng,
  };

  /** Lines from pilots' own calls, as opposed to answers: "? say-again" repeats the last of these. */
  const calls = new WeakSet<RadioLine>();
  const lastLine = new Map<string, { line: RadioLine; voice: VoiceSpec }>();
  let lastCall: { line: RadioLine; voice: VoiceSpec } | null = null;
  const trace: TraceEntry[] = [];
  const airedListeners: Array<(entry: TraceEntry) => void> = [];
  const onAirListeners: Array<(entry: TraceEntry) => void> = [];

  radio.onEvent((e) => {
    const { line, voice } = e.clip;
    if (e.type === 'start') {
      const entry: TraceEntry = { clip: e.clip.id, speaker: line.speaker, callsign: line.callsign, voice: voice.name, text: line.text, start: e.at, end: null, cut: null, replayed: replayed(e.clip.id) };
      trace.push(entry);
      if (line.speaker === 'pilot' && line.callsign !== null) {
        lastLine.set(line.callsign, { line, voice });
        if (calls.has(line)) lastCall = { line, voice };
      }
      for (const listener of onAirListeners) listener(entry);
      return;
    }
    const entry = trace.findLast((t) => t.clip === e.clip.id);
    if (entry === undefined || entry.end !== null || entry.cut !== null) throw new Error(`radio: ${e.type} for clip ${e.clip.id}, which isn't on the air`);
    if (e.type === 'end') entry.end = e.at;
    else entry.cut = e.at;
    for (const listener of airedListeners) listener(entry);
  });

  const look = (sim: Sim) => {
    views = listAircraft(sim);
    for (const v of views) {
      if (!isAircraftType(v.type)) throw new Error(`radio: ${v.callsign} is a ${v.type}, which has no weight class`);
      types.set(v.callsign, v.type);
    }
  };

  const pilotVoice = (callsign: string): VoiceSpec => {
    const me = views.find((v) => v.callsign === callsign);
    const nearby =
      me === undefined
        ? []
        : views
            .filter((v) => v.callsign !== callsign && v.controller === 'ground')
            .map((v) => ({ cs: v.callsign, d: Math.hypot(v.nose[0] - me.nose[0], v.nose[1] - me.nose[1]) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, NEARBY_COUNT)
            .map((n) => n.cs);
    return voices.voiceFor(callsign, nearby);
  };

  const voiceOf = (line: RadioLine): VoiceSpec => {
    return line.callsign === null ? pick(rng, PILOT_VOICES) : pilotVoice(line.callsign);
  };

  /** An arrival call from a flight already handed to the facility it's arriving at is log text only (P.14). */
  const alreadyHandedOff = (event: SimEvent): boolean => {
    if (event.type !== 'arrived') return false;
    const facility = views.find((v) => v.callsign === event.callsign)?.advisories.handoff?.facility;
    return (event.destination.kind === 'runway' && facility === 'tower') || (event.destination.kind === 'ramp' && facility === 'ramp');
  };

  const speakCalls = (events: readonly SimEvent[]) => {
    for (const event of events) {
      if (alreadyHandedOff(event)) continue;
      const line = eventLine(event, ctx);
      if (line === null) continue;
      calls.add(line);
      radio.say(line, voiceOf(line));
    }
  };

  /** The answer to one command, or null for none on the air. */
  const answerTo = (answer: readonly SimEvent[]): { line: RadioLine; voice: VoiceSpec } | null => {
    const first = answer[0];
    if (first === undefined) throw new Error('radio: an answer with no events');
    if (answer.some((e) => e.type === 'not-on-frequency')) return null;
    if (first.type === 'unknown-callsign') {
      const line = stationCallingLine();
      return { line, voice: voiceOf(line) };
    }
    if (first.type === 'say-again-callsign') return lastCall;
    const callsign = first.callsign;
    if (callsign === null || answer.some((e) => e.callsign !== callsign)) throw new Error(`radio: one command's answer names ${answer.map((e) => e.callsign).join(', ')}`);
    const applied: Instruction[] = [];
    const problems: string[] = [];
    for (const e of answer) {
      if (e.type === 'command-applied') applied.push(e.instruction);
      else {
        const line = eventLine(e, ctx);
        if (line === null) throw new Error(`radio: a ${e.type} in an answer has no line`);
        problems.push(line.text);
      }
    }
    const parts: string[] = [];
    if (applied.length > 0) {
      const t: AddressedTransmission = { type: 'transmission', callsign, instructions: applied };
      parts.push(readback(t, ctx, lastLine.get(callsign)?.line.text ?? null).text);
    }
    parts.push(...problems);
    const line: RadioLine = { speaker: 'pilot', callsign, text: parts.join(' ') };
    return { line, voice: pilotVoice(callsign) };
  };

  return {
    trace,
    lastLines: () => new Map([...lastLine].map(([cs, { line }]) => [cs, line.text])),
    onAired: (listener) => void airedListeners.push(listener),
    onAir: (listener) => void onAirListeners.push(listener),
    events(events, sim) {
      look(sim);
      speakCalls(events);
    },
    transmission(events, sim, given?: Reply) {
      look(sim);
      // The player called these flights: their calls still waiting are moot (P.16). Before the
      // batch's own calls and the readback go in. A crossing request has no answer, but names its flight.
      for (const callsign of new Set(events.flatMap((e) => (e.callsign === null ? [] : [e.callsign])))) radio.dropQueued(callsign);
      const answer = events.filter((e) => ANSWER_TYPES.has(e.type));
      speakCalls(events.filter((e) => !ANSWER_TYPES.has(e.type)));
      if (answer.length === 0) {
        given?.none();
        return;
      }
      const reply = given ?? radio.expectReply();
      const said = answerTo(answer);
      if (said === null) reply.none();
      else reply.answer(said.line, said.voice);
    },
    notUnderstood({ callsign, missing }, sim, reply) {
      look(sim);
      const line = callsign === null ? stationCallingLine() : missing === 'taxi-limit' ? missingLimitLine(callsign, ctx) : sayAgainLine(callsign, ctx);
      reply.answer(line, voiceOf(line));
    },
  };
}
