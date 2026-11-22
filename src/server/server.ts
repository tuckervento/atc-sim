// The voice server (PRD §9.2): holds the API keys and relays the three cloud services to the
// game in the browser, over one WebSocket per client (protocol.ts). Safety, as the spike's:
// - bound to 127.0.0.1 only, so nothing off this Mac can reach it
// - the Host header must name this server (a DNS-rebinding page can't pretend to be it)
// - a browser's Origin must be the game's own dev page (no other site can open the socket);
//   a Node client sends no Origin and is allowed
// - one path, /ws; plain HTTP gets 404

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { serveConnection, type ConnectionDeps } from './connection.ts';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 8742;
/** Vite's dev server (`npm run dev`) on port 5173, however the browser names it. */
export const DEV_ORIGINS: readonly string[] = ['http://localhost:5173', 'http://[::1]:5173', 'http://127.0.0.1:5173'];
const MAX_PAYLOAD_BYTES = 1 << 20;

export interface ServerOptions extends ConnectionDeps {
  /** 0 picks a free port (tests, the smoke run). */
  port: number;
  /** Browser origins allowed to connect; default DEV_ORIGINS. */
  origins?: readonly string[];
}

export interface RunningServer {
  /** The address it's bound to: always HOST. */
  address: string;
  port: number;
  close(): Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const origins = new Set(options.origins ?? DEV_ORIGINS);
  let port = options.port;
  const hostAllowed = (req: IncomingMessage) => req.headers.host === `${HOST}:${port}` || req.headers.host === `localhost:${port}`;

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!hostAllowed(req)) {
      res.writeHead(421, { 'Content-Type': 'text/plain' }).end('wrong host\n');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('the voice server speaks WebSocket at /ws\n');
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  server.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const origin = req.headers.origin;
    if (path !== '/ws' || !hostAllowed(req) || (origin !== undefined && !origins.has(origin))) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => serveConnection(ws, options));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, HOST, () => resolve());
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
