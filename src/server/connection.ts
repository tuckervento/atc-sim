// One client of the voice server: its requests routed to the three services (protocol.ts), and
// every frame it's sent checked by the guard. A failed request answers with an `error` frame for
// its id; nothing is dropped silently. The spend meter is checked before each paid request and
// charged after it.

import type { WebSocket } from 'ws';
import { decodeAudio, encodeAudio, parseClientMessage, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import { VOICES, voiceNamed } from '../voice/voices.ts';
import { describeError } from './env.ts';
import { containsKey, WITHHELD_MESSAGE } from './guard.ts';
import type { Services, SttTurn } from './services.ts';
import { CEILING_USD, voiceUsd, type SpendMeter } from './spend.ts';

export interface ConnectionDeps {
  services: Services;
  meter: SpendMeter;
  /** Every loaded key: redacted from errors, and never sent. */
  keys: readonly string[];
  /** Server-side log lines (stderr by default). */
  log?: (line: string) => void;
}

export function serveConnection(ws: WebSocket, deps: ConnectionDeps): void {
  const log = deps.log ?? ((line: string) => console.error(line));
  const turns = new Map<number, SttTurn>();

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

  const handle = async (m: ClientMessage): Promise<void> => {
    switch (m.type) {
      case 'stt-start': {
        if (turns.has(m.id)) throw new Error(`turn ${m.id} is already open`);
        deps.meter.check(CEILING_USD.stt, 'transmission');
        const turn = deps.services.stt.startTurn({ hints: m.hints });
        turns.set(m.id, turn);
        turn.ready.catch((err: unknown) => {
          if (turns.get(m.id) === turn) error(m.id, 'stt', err);
        });
        return;
      }
      case 'stt-end': {
        const turn = turns.get(m.id);
        if (!turn) throw new Error(`no open turn ${m.id}`);
        turns.delete(m.id);
        const r = await turn.finish();
        deps.meter.add(r.usd);
        send({
          type: 'transcript',
          id: m.id,
          text: r.transcript,
          timings: { connectMs: r.connectMs, readyBeforeRelease: r.readyBeforeRelease, finalMs: r.finalMs, audioMs: r.audioMs, usd: r.usd },
        });
        return;
      }
      case 'stt-cancel': {
        turns.get(m.id)?.cancel();
        turns.delete(m.id);
        return;
      }
      case 'interpret': {
        deps.meter.check(CEILING_USD.interpret, 'interpret');
        const r = await deps.services.interpreter.interpret({ prompt: m.prompt, context: m.context, transcript: m.transcript, schema: m.schema });
        deps.meter.add(r.usd);
        send({ type: 'answer', id: m.id, text: r.text, timings: { ms: r.ms, serverMs: r.serverMs, newConnection: r.newConnection, usd: r.usd } });
        return;
      }
      case 'speak': {
        const voice = voiceNamed(m.voice);
        deps.meter.check(voiceUsd(voice.provider, m.text.length), 'speak');
        send({ type: 'speak-start', id: m.id });
        const r = await deps.services.voices[voice.provider].speak({ voice, text: m.text }, (pcm) => {
          if (ws.readyState === ws.OPEN) ws.send(encodeAudio({ kind: 'voice', id: m.id, pcm }));
        });
        deps.meter.add(r.usd);
        send({ type: 'speak-end', id: m.id, timings: { firstByteMs: r.firstByteMs, ms: r.ms, usd: r.usd } });
        return;
      }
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
      const turn = turns.get(frame.id);
      if (!turn) {
        error(frame.id, 'stt', new Error(`audio for turn ${frame.id}, which isn't open`));
        return;
      }
      turn.push(frame.pcm);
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
    handle(message).catch((err: unknown) => error(message.id, where, err));
  });

  ws.on('close', () => {
    for (const turn of turns.values()) turn.cancel();
    turns.clear();
  });

  send({ type: 'hello', voices: VOICES.map((v) => v.name) });
}
