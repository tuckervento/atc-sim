// One client of the voice server: its requests routed to the three services (protocol.ts), and
// every frame it's sent checked by the guard. A failed request answers with an `error` frame for
// its id; nothing is dropped silently. Each paid request reserves its worst-case cost before it's
// sent and settles at its real cost after (budget.ts).
//
// Each connection is one session log (2.7, src/voice/session-log.ts): a `session` row when it
// opens; a `request` row as each paid request finishes or fails (stt-end, interpret, speak), with
// what the meter charged; and the browser's own rows (`log` messages). A row carrying a key is
// withheld, as a frame would be.

import type { WebSocket } from 'ws';
import { CLOSE, decodeAudio, encodeAudio, MIC_SAMPLE_RATE, parseClientMessage, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import { VOICES, voiceNamed } from '../voice/voices.ts';
import { SpendCapError, type Budget, type Reservation } from './budget.ts';
import { describeError } from './env.ts';
import { containsKey, WITHHELD_MESSAGE } from './guard.ts';
import type { Services, SttTurn } from './services.ts';
import type { SessionLog, SessionLogOpener, UnstampedRow } from './session-log.ts';
import { CEILING_USD, interpretCeilingUsd, novaUsd, voiceUsd } from './spend.ts';

/**
 * What a hosted client may ask for (hosted-voice PLAN, Task 3): the game's own prompts and hint
 * lists, and text no longer than the game sends. Without it, whoever has the password has a
 * general-purpose proxy to the providers.
 */
export interface RequestLimits {
  /** Exact interpret.prompt values allowed. */
  prompts: ReadonlySet<string>;
  /** JSON.stringify of each hint list allowed in stt-start. */
  hintLists: ReadonlySet<string>;
  /** Each allowed airport's requestsHash by its id, sent in `hello` so a page that differs can tell (src/voice/requests.ts). */
  hashes: Readonly<Record<string, string>>;
  maxContextChars: number;
  maxTranscriptChars: number;
  maxSpeakChars: number;
}

export interface ConnectionDeps {
  services: Services;
  /** What every paid request reserves from and settles to: a local run's --max-spend, or the hosted day's. */
  budget: Budget;
  /** Every loaded key: redacted from errors, and never sent. */
  keys: readonly string[];
  /** Server-side log lines (stderr by default). */
  log?: (line: string) => void;
  /** Opens this connection's session log. */
  openLog: SessionLogOpener;
  /** Public mode only; absent: no checks (local). */
  limits?: RequestLimits;
  /** Public mode: a request refused for budget gets its error, then the socket closes with CLOSE.budgetSpent. */
  closeOnBudgetSpent?: boolean;
}

/** PCM16 mono at MIC_SAMPLE_RATE. */
const PCM_BYTES_PER_MS = (MIC_SAMPLE_RATE * 2) / 1000;
/** 30 s: what CEILING_USD.stt is the price of. */
export const MAX_TURN_AUDIO_BYTES = 30_000 * PCM_BYTES_PER_MS;

interface OpenTurn {
  id: number;
  turn: SttTurn;
  held: Reservation;
  /** Audio forwarded so far. */
  bytes: number;
  /** Its audio passed MAX_TURN_AUDIO_BYTES, and the player was told. */
  cut: boolean;
}

/** Throws, saying which limit, for a request a hosted client may not make. Nothing is reserved or sent before this. */
function checkLimits(m: ClientMessage, limits: RequestLimits): void {
  const atMost = (what: string, text: string, max: number): void => {
    if (text.length > max) throw new Error(`${m.type}: ${what} is ${text.length} characters, over ${max}`);
  };
  switch (m.type) {
    case 'stt-start':
      if (!limits.hintLists.has(JSON.stringify(m.hints))) throw new Error("stt-start: the hints aren't one of the game's lists");
      return;
    case 'interpret':
      if (!limits.prompts.has(m.prompt)) throw new Error("interpret: the prompt isn't one of the game's");
      if (m.schema !== null) throw new Error("interpret: a schema isn't allowed here");
      atMost('context', m.context, limits.maxContextChars);
      atMost('transcript', m.transcript, limits.maxTranscriptChars);
      return;
    case 'speak':
      atMost('text', m.text, limits.maxSpeakChars);
      return;
    default:
      return;
  }
}

export function serveConnection(ws: WebSocket, deps: ConnectionDeps): void {
  const log = deps.log ?? ((line: string) => console.error(line));
  /** The open speech-to-text turn: one at a time, as a player has one push-to-talk key. */
  let open: OpenTurn | null = null;
  /**
   * The last turn refused, or failed before its release. The player was told then, and the client
   * stops sending for it, so audio and an stt-end already on their way are ignored.
   */
  let told: number | null = null;
  /** What a turn with no result cost: the provider bills the audio it was sent. */
  const soFar = (t: OpenTurn): number => novaUsd(t.bytes / PCM_BYTES_PER_MS);
  /** Ends the open turn with no transcript: cancelled, failed, or open when the socket closed. */
  const drop = (t: OpenTurn): void => {
    t.turn.cancel();
    deps.budget.settle(t.held, soFar(t));
    open = null;
  };
  /** Null once it can't be written: a full disk costs the session its log, not the player their game, or everyone the server. */
  let sessionLog: SessionLog | null = null;
  const logFailed = (err: unknown): void => {
    sessionLog = null;
    log(`voice-server: can't write this session's log, so the rest of it isn't kept: ${describeError(err, deps.keys)}`);
  };
  try {
    sessionLog = deps.openLog();
    if (sessionLog.path !== null) log(`voice-server: a client connected; logging to ${sessionLog.path}`);
  } catch (err) {
    logFailed(err);
  }

  const record = (row: UnstampedRow): void => {
    const withheld = containsKey(JSON.stringify(row), deps.keys);
    if (withheld) log(`voice-server: withheld a log row (${row.kind}) that contained an API key`);
    try {
      sessionLog?.write(withheld ? { kind: 'withheld', what: row.kind } : row);
    } catch (err) {
      logFailed(err);
    }
  };

  const send = (message: ServerMessage): void => {
    if (ws.readyState !== ws.OPEN) return;
    const text = JSON.stringify(message);
    if (containsKey(text, deps.keys)) {
      log(`voice-server: withheld a message (${message.type}) that contained an API key`);
      const id = 'id' in message ? message.id : null;
      ws.send(JSON.stringify({ type: 'error', id, where: 'server', message: WITHHELD_MESSAGE } satisfies ServerMessage));
      return;
    }
    ws.send(text);
  };
  const error = (id: number | null, where: string, err: unknown): void => {
    send({ type: 'error', id, where, message: describeError(err, deps.keys) });
  };

  /** The budget refused a request, with closeOnBudgetSpent: the socket is closing, and nothing more is acted on. */
  let finished = false;
  const reserve = (ceilingUsd: number, what: string): Reservation => {
    try {
      return deps.budget.reserve(ceilingUsd, what);
    } catch (err) {
      // Set here, not where the socket is closed: another request can follow in the same tick.
      if (err instanceof SpendCapError && deps.closeOnBudgetSpent === true) finished = true;
      throw err;
    }
  };

  /** Runs a paid request and settles what was held for it: its cost, or `ifFailed`, since a failed one may still be billed. */
  const charged = async <T extends { usd: number }>(held: Reservation, ifFailed: number, run: () => Promise<T>): Promise<T> => {
    let usd = ifFailed;
    try {
      const r = await run();
      usd = r.usd;
      return r;
    } finally {
      deps.budget.settle(held, usd);
    }
  };

  const handle = async (m: ClientMessage): Promise<void> => {
    // Until the turn opens. Set here, not where the error is sent: audio can follow in the same tick.
    if (m.type === 'stt-start') told = m.id;
    if (deps.limits !== undefined) checkLimits(m, deps.limits);
    switch (m.type) {
      case 'auth':
        // A local server has no password to check, and a public one has checked it before this connection is served.
        return;
      case 'stt-start': {
        if (open !== null) throw new Error(`turn ${open.id} is still open: one at a time`);
        const held = reserve(CEILING_USD.stt, 'transmission');
        let turn: SttTurn;
        try {
          turn = deps.services.stt.startTurn({ hints: m.hints });
        } catch (err) {
          deps.budget.settle(held, 0);
          throw err;
        }
        told = null;
        open = { id: m.id, turn, held, bytes: 0, cut: false };
        turn.ready.catch((err: unknown) => {
          if (open?.turn !== turn) return; // Released or cancelled: stt-end reports it.
          // The client won't send an stt-end for a turn it's been told has failed, so this ends it.
          told = m.id;
          drop(open);
          error(m.id, 'stt', err);
          record({ kind: 'request', service: 'stt', id: m.id, error: describeError(err, deps.keys) });
        });
        return;
      }
      case 'stt-end': {
        if (open?.id !== m.id) {
          if (m.id === told) return;
          throw new Error(`no open turn ${m.id}`);
        }
        const ending = open;
        open = null;
        const r = await charged(ending.held, soFar(ending), () => ending.turn.finish());
        const timings = { connectMs: r.connectMs, readyBeforeRelease: r.readyBeforeRelease, finalMs: r.finalMs, audioMs: r.audioMs, usd: r.usd };
        record({ kind: 'request', service: 'stt', id: m.id, timings });
        send({ type: 'transcript', id: m.id, text: r.transcript, timings });
        return;
      }
      case 'stt-cancel': {
        if (open?.id !== m.id) return;
        drop(open);
        return;
      }
      case 'interpret': {
        const request = { prompt: m.prompt, context: m.context, transcript: m.transcript, schema: m.schema };
        const held = reserve(interpretCeilingUsd(request), 'interpret');
        const r = await charged(held, held.ceilingUsd, () => deps.services.interpreter.interpret(request));
        const timings = { ms: r.ms, serverMs: r.serverMs, newConnection: r.newConnection, usd: r.usd };
        record({ kind: 'request', service: 'interpret', id: m.id, timings });
        send({ type: 'answer', id: m.id, text: r.text, timings });
        return;
      }
      case 'speak': {
        const voice = voiceNamed(m.voice);
        const held = reserve(voiceUsd(voice.provider, m.text.length), 'speak');
        send({ type: 'speak-start', id: m.id });
        const r = await charged(held, held.ceilingUsd, () =>
          deps.services.voices[voice.provider].speak({ voice, text: m.text }, (pcm) => {
            if (ws.readyState === ws.OPEN) ws.send(encodeAudio({ kind: 'voice', id: m.id, pcm }));
          }),
        );
        const timings = { firstByteMs: r.firstByteMs, ms: r.ms, usd: r.usd };
        record({ kind: 'request', service: 'speak', id: m.id, voice: voice.name, chars: m.text.length, timings });
        send({ type: 'speak-end', id: m.id, timings });
        return;
      }
      case 'log':
        record(m.row);
        return;
    }
  };

  ws.on('message', (data, isBinary) => {
    if (finished) return;
    const bytes = data instanceof Buffer ? data : Buffer.concat(data as Buffer[]);
    if (isBinary) {
      let frame: ReturnType<typeof decodeAudio>;
      try {
        frame = decodeAudio(new Uint8Array(bytes));
      } catch (err) {
        error(null, 'protocol', err);
        return;
      }
      if (frame.kind !== 'mic') {
        error(frame.id, 'protocol', new Error(`a client sends mic audio, not ${frame.kind} audio`));
        return;
      }
      if (open?.id !== frame.id) {
        if (frame.id === told) return;
        error(frame.id, 'stt', new Error(`audio for turn ${frame.id}, which isn't open`));
        return;
      }
      const pcm = frame.pcm.subarray(0, MAX_TURN_AUDIO_BYTES - open.bytes);
      if (pcm.length > 0) {
        open.bytes += pcm.length;
        open.turn.push(pcm);
      }
      if (pcm.length < frame.pcm.length && !open.cut) {
        open.cut = true;
        // No id: under the turn's, the client would take the whole turn as failed, not as cut.
        error(null, 'stt', new Error('a transmission is cut at 30 s; the rest was not sent'));
      }
      return;
    }
    let message: ClientMessage;
    try {
      message = parseClientMessage(bytes.toString('utf8'));
    } catch (err) {
      error(null, 'protocol', err);
      return;
    }
    const where = message.type.startsWith('stt') ? 'stt' : message.type;
    const id = 'id' in message ? message.id : null;
    handle(message).catch((err: unknown) => {
      error(id, where, err);
      // A paid request refused or failed: one row for it.
      if (message.type === 'stt-start' || message.type === 'stt-end' || message.type === 'interpret' || message.type === 'speak') {
        record({ kind: 'request', service: message.type === 'interpret' || message.type === 'speak' ? message.type : 'stt', id: message.id, error: describeError(err, deps.keys) });
      }
      if (finished) ws.close(CLOSE.budgetSpent, 'budget spent');
    });
  });

  ws.on('close', () => {
    if (open !== null) drop(open);
  });

  record({ kind: 'session', maxSpendUsd: deps.budget.capUsd });
  send({ type: 'hello', voices: VOICES.map((v) => v.name), protocol: PROTOCOL_VERSION, hashes: deps.limits?.hashes ?? null });
}
