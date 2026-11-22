// A thin wrapper over `ws` for provider clients, ported from spikes/voice-loop/stt/ws.ts: connect
// with auth headers, keep a timestamped log of every JSON message, and wait for a message that
// matches. A wait looks at messages already logged first, so a reply that arrives before the wait
// starts isn't missed, and rejects as soon as the socket closes or errors.

import WebSocket from 'ws';
import { redact, USER_AGENT } from './env.ts';

export type Json = Record<string, unknown>;

export interface LoggedMessage {
  /** performance.now() on arrival. */
  at: number;
  msg: Json;
}

const MAX_ERROR_BODY = 2000;

export class WsSession {
  readonly log: LoggedMessage[] = [];
  readonly connectStartedAt: number;
  openedAt: number | null = null;
  closedAt: number | null = null;
  /** Set when the socket closes or errors; waits reject with it. */
  ended: string | null = null;
  private readonly ws: WebSocket;
  private readonly keys: readonly string[];
  private readonly wakers = new Set<() => void>();

  private constructor(ws: WebSocket, connectStartedAt: number, keys: readonly string[]) {
    this.ws = ws;
    this.connectStartedAt = connectStartedAt;
    this.keys = keys;
  }

  /** Opens `url`. `keys` are redacted from every error message. */
  static connect(url: string, headers: Record<string, string>, timeoutMs: number, keys: readonly string[]): Promise<WsSession> {
    const started = performance.now();
    const ws = new WebSocket(url, { headers: { 'User-Agent': USER_AGENT, ...headers }, handshakeTimeout: timeoutMs });
    const session = new WsSession(ws, started, keys);
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (err: Error | null) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(session);
      };
      ws.on('unexpected-response', (_req, res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (b: Buffer) => {
          if (size < MAX_ERROR_BODY) chunks.push(b);
          size += b.length;
        });
        res.on('end', () => {
          const dgError = res.headers['dg-error'];
          const body = Buffer.concat(chunks).toString('utf8').slice(0, MAX_ERROR_BODY);
          const detail = [typeof dgError === 'string' ? dgError : '', body].filter(Boolean).join(' | ');
          session.end(`HTTP ${res.statusCode} on connect: ${detail}`);
          settle(new Error(redact(`HTTP ${res.statusCode} on connect: ${detail || res.statusMessage}`, keys)));
          ws.terminate();
        });
      });
      ws.on('open', () => {
        session.openedAt = performance.now();
        settle(null);
      });
      ws.on('message', (data, isBinary) => {
        const at = performance.now();
        if (isBinary) {
          session.push({ at, msg: { type: '<binary>' } });
          return;
        }
        const text = String(data);
        try {
          const parsed: unknown = JSON.parse(text);
          session.push({ at, msg: parsed !== null && typeof parsed === 'object' ? (parsed as Json) : { type: '<non-object>', text } });
        } catch {
          session.push({ at, msg: { type: '<unparsable>', text: text.slice(0, 200) } });
        }
      });
      ws.on('error', (err) => {
        session.end(`socket error: ${err.message}`);
        settle(new Error(redact(`socket error: ${err.message}`, keys)));
      });
      ws.on('close', (code, reason) => {
        session.closedAt = performance.now();
        session.end(`socket closed (code ${code}${reason.length ? `, ${reason.toString()}` : ''})`);
        settle(new Error(redact(`socket closed before open (code ${code}, ${reason.toString()})`, keys)));
      });
    });
  }

  private push(entry: LoggedMessage): void {
    this.log.push(entry);
    for (const wake of this.wakers) wake();
  }

  private end(reason: string): void {
    if (this.ended === null) this.ended = redact(reason, this.keys);
    for (const wake of this.wakers) wake();
  }

  sendJson(obj: Json): void {
    this.ws.send(JSON.stringify(obj));
  }

  sendBinary(bytes: Uint8Array): void {
    this.ws.send(bytes);
  }

  /**
   * The first logged message from `fromIndex` on for which `pick` returns a value. Rejects on
   * timeout, when the socket ends, or when `pick` throws.
   */
  waitFor<T>(pick: (msg: Json) => T | undefined, timeoutMs: number, what: string, fromIndex = 0): Promise<{ value: T; at: number; index: number }> {
    return new Promise((resolve, reject) => {
      let next = fromIndex;
      const check = (): void => {
        for (; next < this.log.length; next++) {
          const entry = this.log[next];
          if (!entry) continue;
          let value: T | undefined;
          try {
            value = pick(entry.msg);
          } catch (err) {
            done();
            reject(err instanceof Error ? err : new Error(String(err)));
            return;
          }
          if (value !== undefined) {
            done();
            resolve({ value, at: entry.at, index: next });
            return;
          }
        }
        if (this.ended !== null) {
          done();
          reject(new Error(`while waiting for ${what}: ${this.ended}`));
        }
      };
      const timer = setTimeout(() => {
        done();
        reject(new Error(`timed out after ${timeoutMs} ms waiting for ${what}`));
      }, timeoutMs);
      const done = () => {
        clearTimeout(timer);
        this.wakers.delete(check);
      };
      this.wakers.add(check);
      check();
    });
  }

  /** Closes politely, then forces it after a grace period. Resolves when closed. */
  async close(graceMs = 2000): Promise<void> {
    if (this.closedAt !== null) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.ws.terminate();
        resolve();
      }, graceMs);
      this.ws.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close(1000);
      else {
        clearTimeout(timer);
        resolve();
      }
    });
  }
}
