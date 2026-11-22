// Test helper: a stand-in WebSocket provider on 127.0.0.1, for the Deepgram and Cartesia tests.
// It records the upgrade (path and query, headers) and every frame a client sends, can hold the
// upgrade for a while (to test audio sent before a socket opens), and lets the test answer.

import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

export interface FakeConnection {
  socket: WebSocket;
  /** The upgrade request: path with query, and headers. */
  url: string;
  headers: IncomingMessage['headers'];
  /** Every frame received, in order: JSON objects as parsed, binary as bytes. */
  frames: Array<{ json: Record<string, unknown> } | { binary: Uint8Array }>;
}

export interface FakeProvider {
  /** ws://127.0.0.1:<port> */
  base: string;
  connections: FakeConnection[];
  /** Resolves with the next connection (or the one already waiting). */
  nextConnection(): Promise<FakeConnection>;
  /** Resolves once a JSON frame with this `type` has arrived on `c`. */
  waitForJson(c: FakeConnection, type: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

/** Holds each upgrade for `holdMs` before accepting it; `onJson` sees each JSON frame. */
export async function fakeProvider(options: { holdMs?: number; onJson?: (c: FakeConnection, msg: Record<string, unknown>) => void } = {}): Promise<FakeProvider> {
  const server: Server = createServer();
  const wss = new WebSocketServer({ noServer: true });
  const connections: FakeConnection[] = [];
  const waiting: Array<(c: FakeConnection) => void> = [];
  const wakers = new Set<() => void>();
  let taken = 0;

  server.on('upgrade', (req, sock, head) => {
    setTimeout(() => {
      wss.handleUpgrade(req, sock, head, (socket) => {
        const c: FakeConnection = { socket, url: req.url ?? '', headers: req.headers, frames: [] };
        socket.on('message', (data, isBinary) => {
          const bytes = data instanceof Buffer ? data : Buffer.concat(data as Buffer[]);
          if (isBinary) c.frames.push({ binary: new Uint8Array(bytes) });
          else {
            const msg = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
            c.frames.push({ json: msg });
            options.onJson?.(c, msg);
          }
          for (const wake of wakers) wake();
        });
        connections.push(c);
        waiting.shift()?.(c);
      });
    }, options.holdMs ?? 0);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    base: `ws://127.0.0.1:${port}`,
    connections,
    nextConnection() {
      const ready = connections[taken];
      taken++;
      if (ready) return Promise.resolve(ready);
      return new Promise((resolve) => waiting.push(resolve));
    },
    waitForJson(c, type) {
      return new Promise((resolve) => {
        const check = () => {
          for (const f of c.frames) {
            if ('json' in f && f.json.type === type) {
              wakers.delete(check);
              resolve(f.json);
              return;
            }
          }
        };
        wakers.add(check);
        check();
      });
    },
    async close() {
      for (const c of connections) c.socket.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
