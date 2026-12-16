// The voice server (Phase 2 PLAN, 2.1):
//
//   npm run voice-server -- [--port 8742] [--max-spend 5] [--log-dir voice-logs]
//
// Reads the four keys from the repo root's .env.local, warms every connection, then listens on
// 127.0.0.1 only for the game's dev page (protocol in src/voice/protocol.ts). Ctrl+C stops it and
// prints what the run spent. --max-spend (dollars, default 5) refuses any request that would take
// the run past it. Each connection's session log (2.7) goes to --log-dir (default: the repo root's
// voice-logs/, gitignored), one JSONL file per connection; `npm run voice-report -- <file>` reads one.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { cloudServices, warmUp } from './cloud.ts';
import { DEFAULT_PORT, startServer } from './server.ts';
import { fileSessionLogs } from './session-log.ts';
import { SpendMeter } from './spend.ts';
import { Warmer } from './warm.ts';

function fail(message: string): never {
  console.error(`voice-server: ${message}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: String(DEFAULT_PORT) },
    'max-spend': { type: 'string', default: '5' },
    'log-dir': { type: 'string', default: join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'voice-logs') },
  },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`--port must be a port number, got "${values.port}"`);

let meter: SpendMeter;
let cloud: ReturnType<typeof cloudServices>;
try {
  meter = new SpendMeter(Number(values['max-spend']));
  cloud = cloudServices();
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}

console.log('voice-server: warming up');
try {
  await warmUp(cloud.services, meter, (line) => console.log(line));
} catch (err) {
  fail(`warm-up failed: ${err instanceof Error ? err.message : String(err)}`);
}
const warmer = new Warmer();
warmer.start();

const logDir = resolve(values['log-dir']);
const server = await startServer({ services: cloud.services, budget: meter, keys: cloud.keys, port, openLog: fileSessionLogs(logDir) });
console.log(`voice-server: listening on ws://${server.address}:${server.port}/ws (127.0.0.1 only). Spent so far $${meter.spent.toFixed(4)} of --max-spend $${meter.capUsd}. Session logs in ${logDir}. Ctrl+C stops it.`);

let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  warmer.stop();
  await server.close();
  cloud.close();
  console.log(`voice-server: stopped. This run spent $${meter.spent.toFixed(4)} (estimated at list prices).`);
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
