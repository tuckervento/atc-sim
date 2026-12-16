// The voice server (Phase 2 PLAN, 2.1):
//
//   npm run voice-server -- [--port 8742] [--max-spend 5] [--log-dir voice-logs]
//
// Reads the four keys from the repo root's .env.local, warms every connection, then listens on
// 127.0.0.1 only for the game's dev page (protocol in src/voice/protocol.ts). Ctrl+C stops it and
// prints what the run spent. --max-spend (dollars, default 5) refuses any request that would take
// the run past it. Each connection's session log (2.7) goes to --log-dir (default: the repo root's
// voice-logs/, gitignored), one JSONL file per connection; `npm run voice-report -- <file>` reads one.
//
//   node src/server/main.ts --public
//
// The hosted server (hosted-voice PLAN, Task 6; README, "Hosted voice"): settings and keys from the
// environment (public-config.ts), a password at the door (server.ts's Gate), only the game's own
// requests (airports.ts), and a daily budget kept on disk with the session logs.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadAirportsFrom, requestLimitsFor } from './airports.ts';
import { DailyBudget, type Budget } from './budget.ts';
import { cloudServices, cloudServicesFrom, warmUp, type Cloud } from './cloud.ts';
import { Lockout } from './lockout.ts';
import { parsePublicConfig } from './public-config.ts';
import { DEFAULT_PORT, flyClientIp, startServer, type ServerOptions } from './server.ts';
import { fileSessionLogs } from './session-log.ts';
import { SpendMeter } from './spend.ts';
import { Warmer } from './warm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** On a 1 GB volume: logs can't fill it, so the day's spend can always be saved. The longest session so far is 0.36 MB. */
const HOSTED_LOG_LIMITS = { maxSessionBytes: 5_000_000, maxTotalBytes: 800_000_000 };

/** What differs between the two modes: the server's options, and what to say about them. */
interface Mode {
  cloud: Cloud;
  budget: Budget;
  options: Omit<ServerOptions, 'services' | 'budget' | 'keys'>;
  /** For the line that says it's listening. */
  where: string;
  cap: string;
  logDir: string;
}

function fail(message: string): never {
  console.error(`voice-server: ${message}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    public: { type: 'boolean', default: false },
    port: { type: 'string' },
    'max-spend': { type: 'string' },
    'log-dir': { type: 'string' },
  },
});

function localMode(): Mode {
  const port = Number(values.port ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`--port must be a port number, got "${values.port}"`);
  const budget = new SpendMeter(Number(values['max-spend'] ?? 5));
  const logDir = resolve(values['log-dir'] ?? join(ROOT, 'voice-logs'));
  return { cloud: cloudServices(), budget, options: { port, openLog: fileSessionLogs(logDir) }, where: '127.0.0.1 only', cap: `--max-spend $${budget.capUsd}`, logDir };
}

function publicMode(): Mode {
  for (const [flag, variable] of [['port', 'PORT'], ['max-spend', 'VOICE_DAILY_BUDGET_USD'], ['log-dir', 'VOICE_DATA_DIR']] as const) {
    if (values[flag] !== undefined) throw new Error(`--${flag} doesn't go with --public: set ${variable} instead`);
  }
  const config = parsePublicConfig(process.env);
  const cloud = cloudServicesFrom(process.env);
  const airports = loadAirportsFrom(join(ROOT, 'data', 'airports'));
  const budget = new DailyBudget({ file: join(config.dataDir, 'spend.json'), capUsd: config.dailyBudgetUsd });
  const logDir = join(config.dataDir, 'voice-logs');
  return {
    cloud,
    budget,
    options: {
      port: config.port,
      host: '0.0.0.0',
      origins: config.origins,
      gate: { password: config.password, hostnames: config.hostnames, maxSessions: config.maxSessions, lockout: new Lockout(), clientIp: flyClientIp },
      limits: requestLimitsFor(airports),
      closeOnBudgetSpent: true,
      openLog: fileSessionLogs(logDir, HOSTED_LOG_LIMITS),
    },
    where: `public, for ${config.origins.join(', ')} at ${config.hostnames.join(', ')}; ${airports.map((a) => a.id).join(', ')}; up to ${config.maxSessions} at once`,
    cap: `today's $${budget.capUsd} (UTC)`,
    logDir,
  };
}

let mode: Mode;
try {
  mode = values.public ? publicMode() : localMode();
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
const { cloud, budget } = mode;

console.log('voice-server: warming up');
try {
  await warmUp(cloud.services, budget, (line) => console.log(line));
} catch (err) {
  fail(`warm-up failed: ${err instanceof Error ? err.message : String(err)}`);
}
const warmer = new Warmer();
warmer.start();

const server = await startServer({ ...mode.options, services: cloud.services, budget, keys: cloud.keys });
console.log(`voice-server: listening on ws://${server.address}:${server.port}/ws (${mode.where}). Spent so far $${budget.spent.toFixed(4)} of ${mode.cap}. Session logs in ${mode.logDir}. Ctrl+C stops it.`);

let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  warmer.stop();
  await server.close();
  cloud.close();
  console.log(`voice-server: stopped. ${values.public ? 'Today' : 'This run'} spent $${budget.spent.toFixed(4)} (estimated at list prices).`);
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
