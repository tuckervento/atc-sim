// The soak at several loads (PLAN 1.14; Q, 2026-11-21: "measure, then pick" the load v1 must be
// reliable at): `npm run soak-sweep -- --loads 0.5,0.75,1 --seeds 1-10`.
//
// Each run is src/web/soak/run.ts's `runSession`, as `npm run test:soak` runs it: KJFK with the
// bot's flows (KJFK_FLOWS), at the 31s' peak (or `--config`'s, 3A.14) from KJFK's data (src/web/soak/traffic.ts, peakRates) times the load, for
// `--minutes` of sim time (default the soak's 180), stopping at its first failure. One child
// process per run (this file with `--one`), `--jobs` at a time. Prints a line per run as it ends,
// then a table; `--out <file>` also writes every run as a JSON line.
//
// Each failure is sorted by what its cause alone settles (`sortOf`): a collision or a gridlock
// with tower's or ramp's aircraft in it is the sim's; a ground-only gridlock, a stuck or lost
// aircraft needs a look; the bot throwing is the bot's (or, for "no gate and no free holding
// area", capacity). It's a first pass, not a diagnosis.
//
// Stuck aircraft are zapped by default (1.14, Q 2026-11-21; run.ts's header): removed and listed,
// and the run goes on, so one run lists every stuck case in its seed. So is one member of a
// ground-only gridlock, to break it (Q, 2026-11-22). `--no-zap`: stop at the
// first, as `npm run test:soak` does. A zap is a failure to read, not a pass.
//
// Each run also gets the soak's own gate, `simFaults` (src/web/soak/run.ts): its failure, a jam only
// tower or ramp can break, a takeoff outside its release window, a run that stopped short. A seed passes
// with none, and the last line counts the passes (runway-configs 4.1). To play what `npm run test:soak`
// plays, also give its release times and traffic manager: `--releases 0.4 --traffic-manager peak`.
//
// Exit codes: 0 = every run ran (its failures are results), 1 = a run crashed, 2 = usage.

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { withConfiguration } from '../src/airport/graph.ts';
import { loadAirport } from '../src/airport/load.ts';
import type { SessionEndCause } from '../src/sim/world.ts';
import { KJFK_FLOWS } from '../src/sim/test/kjfk-flows.ts';
import type { Zap } from '../src/sim/test/harness.ts';
import { MISSED_WINDOWS, type MissedWindows } from '../src/sim/release.ts';
import { runSession, simFaults } from '../src/web/soak/run.ts';
import { RELEASE_LATE_S, trafficManagerFor } from '../src/web/game/traffic.ts';
import { peakRates, scaledRates } from '../src/web/soak/traffic.ts';

const SELF = fileURLToPath(import.meta.url);
const DATA_DIR = new URL('../data/airports/', import.meta.url);
const SOAK_MINUTES = 180;
/** As soak.ts's FILL_MIN: departures take about 16 min to fill the way from gate to runway. */
const FILL_MIN = 20;

/** One run's record (the child's JSON line). */
interface Run {
  /** KJFK's configuration it played. */
  configuration: string;
  load: number;
  seed: number;
  minutesAsked: number;
  minutes: number;
  failure: string | null;
  cause: SessionEndCause | null;
  sort: string;
  /** The soak's gate (run.ts `simFaults`): empty for a pass. */
  faults: string[];
  counts: Record<string, number>;
  stuck: { callsign: string; bound: string; since: number; tick: number; state: string }[];
  /** Stuck aircraft removed so the run could go on (zapping on), in order. */
  zaps: Zap[];
  zapped: boolean;
  jammed: number;
  tookOffBy: Record<string, number>;
  landedBy: Record<string, number>;
  goArounds: number;
  /** The ATC delay the bot ran up, minutes (3B.6), and how many of the missed windows were its. */
  atcDelayMin: number;
  missedYours: number;
  /** With --releases only: the share given, and the missed windows (3B.2): how many, and by how many flights. */
  releases?: { share: number; missed: number; flights: number };
  /** With --traffic-manager only (3B.5): the level given, its ground stops, the new release times it gave, and the departures the bot parked. */
  trafficManager?: { level: ManagedLevel; groundStops: number; newReleases: number; parks: number };
  /** Takeoffs an hour after the first FILL_MIN; null if the run was no longer than that. */
  steadyTakeoffsPerHour: number | null;
  maxCrossingWaitS: Record<string, number>;
  bot: { opposingHolds: number; reroutes: number; holdingUses: number; cancelledCrossings: number };
  wallS: number;
}

/** A first pass at whose a failure is, from its cause alone (the header). */
function sortOf(failure: string | null, cause: SessionEndCause | null): string {
  if (failure === null) return 'none';
  if (cause?.kind === 'collision') return 'sim: collision';
  if (cause?.kind === 'gridlock') return cause.aircraft.some((a) => a.controller !== 'ground') ? 'sim: gridlock with tower or ramp' : 'look: ground gridlock';
  if (failure.startsWith('bot:')) return failure.includes('no gate and no free holding area') ? 'bot or capacity: no gate, no holding area' : 'bot';
  if (failure.startsWith('unauthorized crossing')) return 'bot: unauthorized crossing';
  if (failure.startsWith('lost:')) return 'look: lost';
  const stuck = /^stuck: [^,]+, ([^,]+), /.exec(failure);
  if (stuck) return `look: stuck (${stuck[1]})`;
  return 'look';
}

/** The traffic levels with a traffic manager (3B.5). */
type ManagedLevel = 'busy' | 'peak';

/** What a run adds to the soak, off by default: release times (3B.2) and the traffic manager (3B.5). As JSON, a child's last argument. */
interface Extras {
  releaseShare: number | null;
  trafficManager: ManagedLevel | null;
  groundStops: boolean;
  /** What a missed release window costs (3B.11): strict, as the soak, unless `--misses` says. */
  missedWindows?: MissedWindows;
  /** KJFK's configuration (3A.14): its default (the 31s) unless `--config` says; its own peak. */
  configuration?: string;
}

function runOne(load: number, seed: number, minutes: number, zap: boolean, { releaseShare, trafficManager, groundStops, missedWindows, configuration }: Extras): Run {
  const read = (name: string) => JSON.parse(readFileSync(new URL(name, DATA_DIR), 'utf8')) as unknown;
  const kjfk = loadAirport(read('KJFK.json'), read('KJFK.overrides.json'));
  const airport = configuration === undefined ? kjfk : withConfiguration(kjfk, configuration);
  const manager = trafficManager === null ? null : trafficManagerFor(trafficManager, groundStops);
  const releases = releaseShare === null ? undefined : { share: releaseShare, lateS: RELEASE_LATE_S };
  const r = runSession({ airport, seed, minutes, rates: scaledRates(peakRates(airport), load), flows: KJFK_FLOWS, zapStuck: zap, ...(releases ? { releases } : {}), ...(manager ? { trafficManager: manager } : {}), ...(missedWindows ? { missedWindows } : {}) });
  const missed = r.sim.world.rules.missedReleases;
  const cause = r.session.state === 'ended' ? r.session.cause : null;
  const takeoffTicks = r.sim.world.score.departures.map((d) => d.tick);
  const steady = r.minutes <= FILL_MIN ? null : (takeoffTicks.filter((t) => t >= FILL_MIN * 600).length / (r.minutes - FILL_MIN)) * 60;
  return {
    configuration: r.sim.tower.configuration?.id ?? '?',
    load,
    seed,
    minutesAsked: minutes,
    minutes: r.minutes,
    failure: r.failure,
    cause,
    sort: sortOf(r.failure, cause),
    faults: simFaults(r, minutes),
    counts: r.report.counts,
    stuck: r.report.stuck,
    zaps: r.report.zaps,
    zapped: zap,
    jammed: r.report.jammed.length,
    tookOffBy: r.tookOffBy,
    landedBy: r.landedBy,
    goArounds: r.goArounds,
    atcDelayMin: r.sim.world.rules.delays.reduce((sum, d) => sum + Object.values(d.player).reduce((a, b) => a + b, 0), 0) / 600,
    missedYours: missed.filter((m) => m.yours).length,
    steadyTakeoffsPerHour: steady,
    maxCrossingWaitS: Object.fromEntries(Object.entries(r.crossingWaitsS).map(([d, xs]) => [d, Math.max(...xs)])),
    bot: { opposingHolds: r.bot.opposingHolds, reroutes: r.bot.reroutes, holdingUses: r.bot.holdingUses, cancelledCrossings: r.bot.cancelledCrossings },
    wallS: r.wallS,
    ...(releaseShare === null ? {} : { releases: { share: releaseShare, missed: missed.length, flights: new Set(missed.map((m) => m.callsign)).size } }),
    ...(trafficManager === null ? {} : { trafficManager: { level: trafficManager, groundStops: r.sim.world.rules.groundStops.length, newReleases: r.newReleases, parks: r.bot.parks } }),
  };
}

function line(r: Run): string {
  const took = `took off ${Object.keys(r.tookOffBy).sort().map((end) => `${end} ${r.tookOffBy[end] ?? 0}`).join(' / ') || 'none'}`;
  const steady = r.steadyTakeoffsPerHour === null ? '' : ` (${r.steadyTakeoffsPerHour.toFixed(1)}/h after ${FILL_MIN} min)`;
  const zaps = r.zapped ? `; zaps ${r.zaps.length}` : '';
  const head = `load ${r.load} seed ${r.seed}: ${r.minutes.toFixed(1)} min; ${took}${steady}, landed ${r.counts['landed'] ?? 0}, at gate ${r.counts['atGate'] ?? 0}, go-arounds ${r.goArounds}, crossings cancelled ${r.bot.cancelledCrossings}; [${r.sort}] ${r.failure ?? 'no failure'}${zaps}; wall ${r.wallS.toFixed(0)} s`;
  return [head, ...r.faults.map((f) => `  sim fault: ${f}`), ...r.zaps.map(zapLine)].join('\n');
}

/** All the runs, in one line. A seed passes with no sim fault, zapped or not. */
function totals(runs: readonly Run[]): string {
  const sum = (of: (r: Run) => number) => runs.reduce((n, r) => n + of(r), 0);
  const took = sum((r) => Object.values(r.tookOffBy).reduce((a, b) => a + b, 0));
  const configurations = [...new Set(runs.map((r) => r.configuration))].join(', ');
  return `${configurations}: ${runs.filter((r) => r.faults.length === 0).length} of ${runs.length} passed; took off ${took}, landed ${sum((r) => r.counts['landed'] ?? 0)}; collisions ${sum((r) => (r.cause?.kind === 'collision' ? 1 : 0))}, gridlocks ${sum((r) => (r.failure?.startsWith('gridlock') ? 1 : 0))}, jammed ${sum((r) => r.jammed)}, zaps ${sum((r) => r.zaps.length)}`;
}

/** A zap: who, why, and how many came before it (what follows a zap is read with that in mind). */
function zapLine(z: Zap): string {
  const stuck = z.stuck.map((s) => `${s.bound} since t${s.since}, ${s.state}`).join('; ');
  const why = z.cause === 'gridlock' ? `gridlock with ${z.with.join(', ')}${stuck === '' ? '' : `; ${stuck}`}` : stuck;
  return `  zap ${z.after + 1} at t${z.tick} (${(z.tick / 600).toFixed(1)} min): ${z.callsign}: ${why}`;
}

function child(load: number, seed: number, minutes: number, zap: boolean, extras: Extras): Promise<Run> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [SELF, '--one', String(load), String(seed), String(minutes), zap ? 'zap' : 'no-zap', JSON.stringify(extras)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('close', (code) => {
      const last = out.trim().split('\n').at(-1);
      if (code !== 0 || last === undefined || last === '') return reject(new Error(`load ${load} seed ${seed}: exit ${code}\n${err.trim()}`));
      resolve(JSON.parse(last) as Run);
    });
  });
}

function parseSeeds(s: string): number[] {
  const range = /^(\d+)-(\d+)$/.exec(s);
  if (range) {
    const [a, b] = [Number(range[1]), Number(range[2])];
    if (!(a <= b)) throw new Error(`--seeds: expected a range low-high, got '${s}'`);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  const seeds = s.split(',').map(Number);
  if (seeds.some((n) => !Number.isInteger(n))) throw new Error(`--seeds: expected integers (e.g. 1-10 or 1,4,7), got '${s}'`);
  return seeds;
}

async function main(argv: string[]): Promise<number> {
  if (argv[0] === '--one') {
    const [load, seed, minutes] = argv.slice(1, 4).map(Number);
    const zap = argv[4];
    if (load === undefined || seed === undefined || minutes === undefined || (zap !== 'zap' && zap !== 'no-zap')) throw new Error('--one: expected <load> <seed> <minutes> zap|no-zap [extras as JSON]');
    const extras: Extras = argv[5] === undefined ? { releaseShare: null, trafficManager: null, groundStops: false } : (JSON.parse(argv[5]) as Extras);
    process.stdout.write(`${JSON.stringify(runOne(load, seed, minutes, zap === 'zap', extras))}\n`);
    return 0;
  }
  const zap = !argv.includes('--no-zap');
  const args = argv.filter((a) => a !== '--no-zap');
  const opts = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const [k, v] = [args[i], args[i + 1]];
    if (k === undefined || !k.startsWith('--') || v === undefined) {
      console.error('usage: npm run soak-sweep -- --loads 0.5,0.75,1 --seeds 1-10 [--minutes 180] [--jobs N] [--out runs.jsonl] [--no-zap] [--releases 0.3] [--traffic-manager busy|peak [--ground-stops on]] [--misses strict|late|short] [--config 31s|4s|22L-22R|…]');
      return 2;
    }
    opts.set(k.slice(2), v);
  }
  const loads = (opts.get('loads') ?? '1').split(',').map(Number);
  if (loads.some((x) => !(x > 0))) throw new Error(`--loads: expected positive numbers, got '${opts.get('loads')}'`);
  const seeds = parseSeeds(opts.get('seeds') ?? '1-10');
  const minutes = Number(opts.get('minutes') ?? SOAK_MINUTES);
  const jobs = Number(opts.get('jobs') ?? Math.max(1, cpus().length - 1));
  // Release times for this share of departures (3B.2): off by default, as in the soak.
  const releaseOpt = opts.get('releases');
  const releaseShare = releaseOpt === undefined ? null : Number(releaseOpt);
  if (releaseShare !== null && !(releaseShare >= 0 && releaseShare <= 1)) throw new Error(`--releases: expected a share 0–1, got '${releaseOpt}'`);
  const groundStops = opts.get('ground-stops') ?? 'off';
  if (groundStops !== 'on' && groundStops !== 'off') throw new Error(`--ground-stops: expected on or off, got '${groundStops}'`);
  // New release times (3B.5), and ground stops with --ground-stops on: off by default, as in the soak.
  const trafficManager = opts.get('traffic-manager') ?? null;
  if (trafficManager !== null && trafficManager !== 'busy' && trafficManager !== 'peak') throw new Error(`--traffic-manager: expected busy or peak, got '${trafficManager}'`);
  // What a missed release window costs (3B.11): strict by default, as in the soak.
  const misses = opts.get('misses') ?? 'strict';
  if (!(MISSED_WINDOWS as readonly string[]).includes(misses)) throw new Error(`--misses: expected strict, late or short, got '${misses}'`);
  // KJFK's configuration (3A.14): the default (31s) unless given.
  const configuration = opts.get('config');
  const queue = loads.flatMap((load) => seeds.map((seed) => ({ load, seed })));
  const runs: Run[] = [];
  let crashed = 0;
  const worker = async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      try {
        const r = await child(next.load, next.seed, minutes, zap, { releaseShare, trafficManager, groundStops: groundStops === 'on', missedWindows: misses as MissedWindows, ...(configuration === undefined ? {} : { configuration }) });
        runs.push(r);
        console.info(line(r));
      } catch (e) {
        crashed += 1;
        console.error(e instanceof Error ? e.message : String(e));
      }
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  runs.sort((a, b) => a.load - b.load || a.seed - b.seed);
  const out = opts.get('out');
  if (out !== undefined) writeFileSync(out, runs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.info(`\nload | seed | minutes | sort | sim faults${zap ? ' | zaps' : ''}`);
  for (const r of runs) console.info(`${r.load} | ${r.seed} | ${r.minutes.toFixed(1)} | ${r.sort} | ${r.faults.join('; ')}${zap ? ` | ${r.zaps.map((z) => z.callsign).join(', ')}` : ''}${r.releases ? ` | missed ${r.releases.missed} (${r.releases.flights} flights)` : ''}${r.trafficManager ? ` | ${r.trafficManager.groundStops} stops, ${r.trafficManager.newReleases} new releases, ${r.trafficManager.parks} parked` : ''}`);
  if (runs.length > 0) console.info(`\n${totals(runs)}${crashed === 0 ? '' : `; ${crashed} crashed`}`);
  return crashed === 0 ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
