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
import { decodeAudio, encodeAudio, parseClientMessage, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import { VOICES, voiceNamed } from '../voice/voices.ts';
import type { Budget, Reservation } from './budget.ts';
import { describeError } from './env.ts';
import { containsKey, WITHHELD_MESSAGE } from './guard.ts';
import type { Services, SttTurn } from './services.ts';
import type { SessionLogOpener, UnstampedRow } from './session-log.ts';
import { CEILING_USD, voiceUsd } from './spend.ts';

export interface ConnectionDeps {
  services: Services;
  meter: Budget;
  /** Every loaded key: redacted from errors, and never sent. */
  keys: readonly string[];
  /** Server-side log lines (stderr by default). */
  log?: (line: string) => void;
  /** Opens this connection's session log. */
  openLog: SessionLogOpener;
}

export function serveConnection(ws: WebSocket, deps: ConnectionDeps): void {
  const log = deps.log ?? ((line: string) => console.error(line));
  /** The open speech-to-text turns, each with its held ceiling. */
  const turns = new Map<number, { turn: SttTurn; held: Reservation }>();
  /** A turn cancelled, or open when the socket closed: charged nothing. */
  const drop = ({ turn, held }: { turn: SttTurn; held: Reservation }): void => {
    turn.cancel();
    deps.meter.settle(held, 0);
  };
  const sessionLog = deps.openLog();
  if (sessionLog.path !== null) log(`voice-server: a client connected; logging to ${sessionLog.path}`);

  const record = (row: UnstampedRow): void => {
    if (containsKey(JSON.stringify(row), deps.keys)) {
      log(`voice-server: withheld a log row (${row.kind}) that contained an API key`);
      sessionLog.write({ kind: 'withheld', what: row.kind });
      return;
    }
    sessionLog.write(row);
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

  /** Runs a paid request and settles what was held for it: its cost, or nothing if it failed. */
  const charged = async <T extends { usd: number }>(held: Reservation, run: () => Promise<T>): Promise<T> => {
    let usd = 0;
    try {
      const r = await run();
      usd = r.usd;
      return r;
    } finally {
      deps.meter.settle(held, usd);
    }
  };

  const handle = async (m: ClientMessage): Promise<void> => {
    switch (m.type) {
      case 'auth':
        // A local server has no password to check, and a public one has checked it before this connection is served.
        return;
      case 'stt-start': {
        if (turns.has(m.id)) throw new Error(`turn ${m.id} is already open`);
        const held = deps.meter.reserve(CEILING_USD.stt, 'transmission');
        let turn: SttTurn;
        try {
          turn = deps.services.stt.startTurn({ hints: m.hints });
        } catch (err) {
          deps.meter.settle(held, 0);
          throw err;
        }
        turns.set(m.id, { turn, held });
        turn.ready.catch((err: unknown) => {
          if (turns.get(m.id)?.turn === turn) error(m.id, 'stt', err);
        });
        return;
      }
      case 'stt-end': {
        const open = turns.get(m.id);
        if (!open) throw new Error(`no open turn ${m.id}`);
        turns.delete(m.id);
        const r = await charged(open.held, () => open.turn.finish());
        const timings = { connectMs: r.connectMs, readyBeforeRelease: r.readyBeforeRelease, finalMs: r.finalMs, audioMs: r.audioMs, usd: r.usd };
        record({ kind: 'request', service: 'stt', id: m.id, timings });
        send({ type: 'transcript', id: m.id, text: r.transcript, timings });
        return;
      }
      case 'stt-cancel': {
        const open = turns.get(m.id);
        if (!open) return;
        turns.delete(m.id);
        drop(open);
        return;
      }
      case 'interpret': {
        const held = deps.meter.reserve(CEILING_USD.interpret, 'interpret');
        const r = await charged(held, () => deps.services.interpreter.interpret({ prompt: m.prompt, context: m.context, transcript: m.transcript, schema: m.schema }));
        const timings = { ms: r.ms, serverMs: r.serverMs, newConnection: r.newConnection, usd: r.usd };
        record({ kind: 'request', service: 'interpret', id: m.id, timings });
        send({ type: 'answer', id: m.id, text: r.text, timings });
        return;
      }
      case 'speak': {
        const voice = voiceNamed(m.voice);
        const held = deps.meter.reserve(voiceUsd(voice.provider, m.text.length), 'speak');
        send({ type: 'speak-start', id: m.id });
        const r = await charged(held, () =>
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
      const open = turns.get(frame.id);
      if (!open) {
        error(frame.id, 'stt', new Error(`audio for turn ${frame.id}, which isn't open`));
        return;
      }
      open.turn.push(frame.pcm);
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
      // A paid request's last step failed: one row for it. (A refused stt-start fails again at its stt-end.)
      if (message.type === 'stt-end' || message.type === 'interpret' || message.type === 'speak') {
        record({ kind: 'request', service: message.type === 'stt-end' ? 'stt' : message.type, id: message.id, error: describeError(err, deps.keys) });
      }
    });
  });

  ws.on('close', () => {
    for (const open of turns.values()) drop(open);
    turns.clear();
  });

  record({ kind: 'session', maxSpendUsd: deps.meter.capUsd });
  send({ type: 'hello', voices: VOICES.map((v) => v.name), protocol: PROTOCOL_VERSION });
}
