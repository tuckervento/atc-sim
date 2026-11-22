// Keeps the HTTPS connections to the HTTP providers warm between transmissions. Ported from
// spikes/voice-loop/live/warm.ts.
//
// Why: Node's fetch closes an idle keep-alive socket after about 4 s when the server sends no
// Keep-Alive hint, and none of these do. Measured in Phase 0 (2026-11-14): reused after a 1 s gap,
// a new connection after 6 s and 20 s gaps. A cold OpenAI request cost about +0.44 s, and
// transmissions come 10-30 s apart.
//
// How: every 2.5 s, one unauthenticated GET per host (no key is sent; a warm edge answers 401 or
// 404 in about 50-200 ms). A host is skipped while a real request to it is in flight, so a ping
// never pushes a real request onto a second connection.

import { USER_AGENT } from './env.ts';

const PING_MS = 2500;
const PING_PATHS: Readonly<Record<string, string>> = {
  'api.openai.com': '/v1/models',
  'api.elevenlabs.io': '/v1/models',
};

const busy = new Map<string, number>();

/** Wrap every real request to a pinged host in this. */
export async function onHost<T>(host: string, fn: () => Promise<T>): Promise<T> {
  busy.set(host, (busy.get(host) ?? 0) + 1);
  try {
    return await fn();
  } finally {
    busy.set(host, (busy.get(host) ?? 1) - 1);
  }
}

export class Warmer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly pinging = new Set<string>();
  pings = 0;
  pingErrors = 0;

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      for (const [host, path] of Object.entries(PING_PATHS)) {
        if ((busy.get(host) ?? 0) > 0 || this.pinging.has(host)) continue;
        this.pinging.add(host);
        fetch(`https://${host}${path}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(5000) })
          .then((r) => r.arrayBuffer())
          .then(() => {
            this.pings++;
          })
          .catch(() => {
            this.pingErrors++;
          })
          .finally(() => this.pinging.delete(host));
      }
    }, PING_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
