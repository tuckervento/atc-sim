// Cartesia sonic-3.6 over one long-lived WebSocket (Phase 0's pick for about two thirds of
// flights: Q's ears favoured it, and its first audio was faster, 147 ms against 177 live).
// Ported from spikes/voice-loop/live/tts.ts (CartesiaSocket), WebSocket only: Q picked that
// transport, so the spike's HTTP one isn't here.
//
// - wss://api.cartesia.ai/tts/websocket, with X-API-Key and Cartesia-Version headers.
// - One context per line, `continue: false`. Audio comes as base64 "chunk" messages and ends
//   with "done" (API reference read by Phase 0, 2026-11-14).
// - A ws ping every 15 s keeps the socket open. If it closes, the next line opens a new one.

import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { VOICE_SAMPLE_RATE } from '../voice/protocol.ts';
import type { VoiceSpec } from '../voice/voices.ts';
import { describeError, redact, USER_AGENT } from './env.ts';
import { Aligner } from './pcm.ts';
import type { SpeakResult, Voice } from './services.ts';
import { voiceUsd } from './spend.ts';

export const ENDPOINT = 'wss://api.cartesia.ai/tts/websocket';
export const MODEL = 'sonic-3.6';
export const VERSION = '2026-08-14';
const CONNECT_TIMEOUT_MS = 10_000;
const LINE_TIMEOUT_MS = 15_000;
const PING_MS = 15_000;

export interface CartesiaOptions {
  key: string;
  /** The WebSocket endpoint; a fake one in tests. */
  endpoint?: string;
}

interface Pending {
  onChunk: (bytes: Uint8Array) => void;
  resolve: () => void;
  reject: (e: Error) => void;
}

export function cartesiaVoice(options: CartesiaOptions): Voice & { close(): void } {
  const endpoint = options.endpoint ?? ENDPOINT;
  const keys = [options.key];
  const pending = new Map<string, Pending>();
  let ws: WebSocket | null = null;
  let opening: Promise<WebSocket> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const rejectAll = (e: Error) => {
    for (const [id, p] of pending) {
      pending.delete(id);
      p.reject(e);
    }
  };

  const connect = (): Promise<WebSocket> =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(`${endpoint}?cartesia_version=${VERSION}`, {
        headers: { 'X-API-Key': options.key, 'Cartesia-Version': VERSION, 'User-Agent': USER_AGENT },
        handshakeTimeout: CONNECT_TIMEOUT_MS,
      });
      let opened = false;
      socket.on('unexpected-response', (_req, res) => {
        let body = '';
        res.on('data', (b: Buffer) => {
          if (body.length < 2000) body += b.toString();
        });
        res.on('end', () => reject(new Error(redact(`HTTP ${res.statusCode} on connect: ${body}`, keys))));
      });
      socket.on('open', () => {
        opened = true;
        resolve(socket);
      });
      socket.on('message', (data, isBinary) => {
        if (isBinary) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const id = typeof msg.context_id === 'string' ? msg.context_id : null;
        const p = id === null ? undefined : pending.get(id);
        if (msg.type === 'error') {
          const e = new Error(redact(`Cartesia error ${String(msg.status_code ?? '')}: ${String(msg.title ?? '')} ${String(msg.message ?? '')}`, keys));
          if (p && id !== null) {
            pending.delete(id);
            p.reject(e);
          } else rejectAll(e);
          return;
        }
        if (!p || id === null) return;
        if (msg.type === 'chunk' && typeof msg.data === 'string') p.onChunk(new Uint8Array(Buffer.from(msg.data, 'base64')));
        if (msg.type === 'done' || msg.done === true) {
          pending.delete(id);
          p.resolve();
        }
      });
      socket.on('error', (err) => {
        if (!opened) reject(new Error(redact(`socket error: ${err.message}`, keys)));
      });
      socket.on('close', (code, reason) => {
        if (ws === socket) ws = null;
        const e = new Error(redact(`socket closed (code ${code}${reason.length ? `, ${reason.toString()}` : ''})`, keys));
        if (!opened) reject(e);
        rejectAll(e);
      });
    });

  const socket = async (): Promise<WebSocket> => {
    if (ws && ws.readyState === WebSocket.OPEN) return ws;
    opening ??= connect().finally(() => {
      opening = null;
    });
    ws = await opening;
    if (!pingTimer) {
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) ws.ping();
      }, PING_MS);
      pingTimer.unref();
    }
    return ws;
  };

  return {
    async speak({ voice, text }: { voice: VoiceSpec; text: string }, onPcm: (pcm: Uint8Array) => void): Promise<SpeakResult> {
      if (voice.provider !== 'cartesia') throw new Error(`voice ${voice.name} is an ${voice.provider} voice, not Cartesia's`);
      const t0 = performance.now();
      let firstByteAt: number | null = null;
      let bytes = 0;
      const align = new Aligner((pcm) => {
        bytes += pcm.length;
        onPcm(pcm);
      });
      try {
        const s = await socket();
        const contextId = randomUUID();
        const done = new Promise<void>((resolve, reject) => {
          pending.set(contextId, {
            onChunk: (b) => {
              firstByteAt ??= performance.now();
              align.push(b);
            },
            resolve,
            reject,
          });
          setTimeout(() => {
            if (pending.delete(contextId)) reject(new Error(`no "done" after ${LINE_TIMEOUT_MS} ms`));
          }, LINE_TIMEOUT_MS).unref();
        });
        const request: Record<string, unknown> = {
          model_id: MODEL,
          transcript: text,
          voice: { id: voice.id },
          output_format: { container: 'raw', encoding: 'pcm_s16le', sample_rate: VOICE_SAMPLE_RATE },
          context_id: contextId,
          continue: false,
          language: 'en',
          generation_config: { speed: voice.speed },
        };
        if (voice.accent !== null) request.accent = voice.accent;
        s.send(JSON.stringify(request));
        await done;
      } catch (err) {
        throw new Error(`voice ${voice.name} (Cartesia): ${describeError(err, keys)}`);
      }
      if (bytes === 0 || firstByteAt === null) throw new Error(`voice ${voice.name} (Cartesia): done with no audio`);
      return { firstByteMs: firstByteAt - t0, ms: performance.now() - t0, chars: text.length, usd: voiceUsd('cartesia', text.length) };
    },
    close() {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = null;
      ws?.close(1000);
      ws = null;
    },
  };
}
