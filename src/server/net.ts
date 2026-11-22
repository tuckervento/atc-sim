// Counts new TCP/TLS connections per host, from Node's fetch (undici) diagnostics channel, so a
// request can say whether it opened one (a cold OpenAI request cost about +0.44 s in Phase 0).
// Ported from spikes/voice-loop/interp/net.ts. Requests to one host run one at a time in
// practice, so a request that saw the count rise opened a new connection.

import diagnostics from 'node:diagnostics_channel';

const counts = new Map<string, number>();
let subscribed = false;

/** Starts counting. Idempotent; call it once at startup. */
export function trackConnections(): void {
  if (subscribed) return;
  subscribed = true;
  diagnostics.subscribe('undici:client:connected', (message) => {
    const params = (message as { connectParams?: { host?: string; hostname?: string } }).connectParams;
    const host = params?.hostname ?? params?.host ?? 'unknown';
    counts.set(host, (counts.get(host) ?? 0) + 1);
  });
}

/** Connections opened to `host` so far; 0 if counting hasn't started (as under a stubbed fetch). */
export function connectionCount(host: string): number {
  return counts.get(host) ?? 0;
}
