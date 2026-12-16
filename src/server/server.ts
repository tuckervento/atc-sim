// The voice server (PRD §9.2): holds the API keys and relays the three cloud services to the
// game in the browser, over one WebSocket per client (protocol.ts). Safety, as the spike's:
// - bound to 127.0.0.1 only, so nothing off this Mac can reach it
// - the Host header must name this server (a DNS-rebinding page can't pretend to be it)
// - a browser's Origin must be the game's own dev page (no other site can open the socket);
//   a Node client sends no Origin and is allowed
// - one path, /ws; plain HTTP gets 404
//
// With a `gate` (public mode; hosted-voice PLAN, Task 5) it faces the internet instead:
// - the Host must be one of the gate's, and every client must have an allowed Origin
// - nothing is served until the client's first message is the shared password, within 5 s. Too many
//   wrong ones lock the address out (lockout.ts), and only so many players fit at once. Both are
//   checked when the socket opens and again when the password comes
// - players are pinged, and one who stops answering is let go
// A refusal closes the socket with one of protocol.ts's CLOSE codes, and is logged with no address
// and nothing the client sent.

import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { CLOSE, closeReason, parseClientMessage, type ClientMessage } from '../voice/protocol.ts';
import { serveConnection, type ConnectionDeps } from './connection.ts';
import { describeError } from './env.ts';
import { lockKey, type Lockout } from './lockout.ts';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 8742;
/** Vite's dev server (`npm run dev`) on port 5173, however the browser names it. */
export const DEV_ORIGINS: readonly string[] = ['http://localhost:5173', 'http://[::1]:5173', 'http://127.0.0.1:5173'];
const MAX_PAYLOAD_BYTES = 1 << 20;
const AUTH_TIMEOUT_MS = 5000;
const HEARTBEAT_MS = 20_000;

/** Compared as hashes, in constant time, so how long a wrong answer takes says nothing about the right one. */
export function passwordMatches(given: string, expected: string): boolean {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

/** Public mode (hosted-voice PLAN, Task 5): who gets past the door. */
export interface Gate {
  password: string;
  /** Allowed Host header values, exact. */
  hostnames: readonly string[];
  maxSessions: number;
  lockout: Lockout;
  /** The address a wrong password counts against: flyClientIp on Fly. */
  clientIp(req: IncomingMessage): string;
  now?: () => number;
  /** How long a client has to send the password. Default 5000. */
  authTimeoutMs?: number;
  /** How often each player is pinged; one that hasn't answered by the next ping is gone. Default 20 000. */
  heartbeatMs?: number;
}

/** Fly: the fly-client-ip header, which its proxy sets; else the socket's remote address. */
export function flyClientIp(req: IncomingMessage): string {
  const header = req.headers['fly-client-ip'];
  return typeof header === 'string' && header !== '' ? header : (req.socket.remoteAddress ?? 'unknown');
}

/**
 * Pings every `everyMs`, and ends the socket when a ping went unanswered by the next. A laptop that
 * slept or lost its network says nothing, and would keep its slot; and a paused game sends
 * nothing, which a proxy in between could take for an idle connection. Browsers answer by
 * themselves. Returns what stops it.
 */
function ping(ws: WebSocket, everyMs: number): () => void {
  let answered = true;
  ws.on('pong', () => (answered = true));
  const timer = setInterval(() => {
    if (!answered) {
      ws.terminate();
      return;
    }
    answered = false;
    ws.ping();
  }, everyMs);
  return () => clearInterval(timer);
}

/** Whether a client's first frame is an auth message with the password. */
function isPassword(data: RawData, isBinary: boolean, password: string): boolean {
  if (isBinary) return false;
  let m: ClientMessage;
  try {
    m = parseClientMessage(data.toString());
  } catch {
    // Not reported: a parse error repeats the start of the frame, which may hold the password.
    return false;
  }
  return m.type === 'auth' && passwordMatches(m.password, password);
}

export interface ServerOptions extends ConnectionDeps {
  /** 0 picks a free port (tests, the smoke run). */
  port: number;
  /** The address to listen on. Default HOST, this Mac only; public mode passes 0.0.0.0. */
  host?: string;
  /** Public mode: the password and the limits. Absent: local mode, no password. */
  gate?: Gate;
  /** Browser origins allowed to connect; default DEV_ORIGINS. */
  origins?: readonly string[];
}

export interface RunningServer {
  /** The address it's bound to: HOST, unless `host` says otherwise. */
  address: string;
  port: number;
  close(): Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? ((line: string) => console.error(line));
  const origins = new Set(options.origins ?? DEV_ORIGINS);
  let port = options.port;
  const { gate } = options;
  const hostAllowed = (req: IncomingMessage) => {
    const { host } = req.headers;
    if (gate !== undefined) return host !== undefined && gate.hostnames.includes(host);
    return host === `${HOST}:${port}` || host === `localhost:${port}`;
  };
  // A Node client sends no Origin. Only local mode has any (the smoke run), so only local mode lets one in.
  const originAllowed = (req: IncomingMessage) => {
    const { origin } = req.headers;
    return origin === undefined ? gate === undefined : origins.has(origin);
  };

  /** Public mode: the players in, by password. */
  let sessions = 0;
  /** Public mode: nothing is served, and nothing sent, until the client's first message is the password. */
  const guard = (ws: WebSocket, req: IncomingMessage, g: Gate): void => {
    const now = g.now ?? Date.now;
    const address = lockKey(g.clientIp(req));
    const refuse = (code: number): void => {
      const reason = closeReason(code) ?? String(code);
      log(`voice-server: refused a connection: ${reason}`);
      ws.close(code, reason);
    };
    /** Refuses a locked-out address, or anyone when every slot is taken. True if it did. */
    const turnedAway = (): boolean => {
      const code = g.lockout.isLocked(address, now()) ? CLOSE.lockedOut : sessions >= g.maxSessions ? CLOSE.full : null;
      if (code !== null) refuse(code);
      return code !== null;
    };
    if (turnedAway()) return;
    const onFirst = (data: RawData, isBinary: boolean): void => {
      clearTimeout(timer);
      // Again: many sockets can open before any of them has guessed wrong, or taken a slot.
      if (turnedAway()) return;
      if (!isPassword(data, isBinary, g.password)) {
        g.lockout.fail(address, now());
        refuse(CLOSE.badPassword);
        return;
      }
      sessions++;
      const stopPinging = ping(ws, g.heartbeatMs ?? HEARTBEAT_MS);
      ws.once('close', () => {
        sessions--;
        stopPinging();
      });
      serveConnection(ws, options);
    };
    const timer = setTimeout(() => {
      ws.off('message', onFirst);
      refuse(CLOSE.authTimeout);
    }, g.authTimeoutMs ?? AUTH_TIMEOUT_MS);
    ws.once('message', onFirst);
    ws.once('close', () => clearTimeout(timer));
  };

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!hostAllowed(req)) {
      res.writeHead(421, { 'Content-Type': 'text/plain' }).end('wrong host\n');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('the voice server speaks WebSocket at /ws\n');
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  server.on('upgrade', (req, socket, head) => {
    // Node leaves the raw socket with no error listener, and an error on it would end the process.
    socket.on('error', (err) => log(`voice-server: a connection failed before it opened: ${describeError(err, options.keys)}`));
    // Null for an address that can't be parsed ("//").
    const path = URL.parse(req.url ?? '/', 'http://x')?.pathname;
    if (path !== '/ws' || !hostAllowed(req) || !originAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      // ws has closed the socket by then (a message over the limit, a malformed frame). With no
      // listener the error would end the process.
      ws.on('error', (err) => log(`voice-server: closed a socket on an error: ${describeError(err, options.keys)}`));
      if (gate === undefined) serveConnection(ws, options);
      else guard(ws, req, gate);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, options.host ?? HOST, () => resolve());
  });
  const address = server.address() as AddressInfo;
  port = address.port;

  return {
    address: address.address,
    port,
    async close() {
      for (const c of wss.clients) c.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
