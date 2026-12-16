// The voice regression tool's logic (main.ts runs it; the header there says when to). Exported
// as `main(argv, io)` so a test can run the dry run with stubbed fetch and sockets.

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { indexAirport } from '../../src/airport/graph.ts';
import { loadAirport } from '../../src/airport/load.ts';
import { deepgramStt } from '../../src/server/deepgram.ts';
import { readEnvFile, requireKey } from '../../src/server/env.ts';
import { trackConnections } from '../../src/server/net.ts';
import type { SttTurn } from '../../src/server/services.ts';
import { CEILING_USD, novaUsd, SpendMeter } from '../../src/server/spend.ts';
import { Warmer } from '../../src/server/warm.ts';
import type { Transmission } from '../../src/sim/commands.ts';
import { parseTerse } from '../../src/sim/terse.ts';
import { MIC_SAMPLE_RATE } from '../../src/voice/protocol.ts';
import { FIELD_LABELS, FIELDS, scoreLine, scoreRefusal, stageStats, tally, type LineScore } from '../../src/voice/regression-score.ts';
import { sttHints } from '../../src/voice/vocab.ts';
import { LINES, type Line } from './fixture.ts';
import { lineSituation } from './situation.ts';
import { DEFAULT_VARIANT, VARIANTS } from './variant.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Where the recordings live in the checkout they were made in (gitignored). */
const AUDIO_REL = 'spikes/voice-loop/test-set/audio/';
const FRAME_MS = 20;

export interface Io {
  log(line: string): void;
  error(line: string): void;
  /** The keys file; the repo root's .env.local by default. */
  envPath?: string;
}

/** The main checkout's audio folder, when this runs in a git worktree under it. */
function mainCheckoutAudio(): string {
  const marker = `${join('.claude', 'worktrees')}`;
  const at = ROOT.indexOf(`/${marker}/`);
  return at < 0 ? join(ROOT, AUDIO_REL) : join(ROOT.slice(0, at), AUDIO_REL);
}

/** A recording as PCM16LE mono at 16 kHz, decoded by ffmpeg (as src/server/smoke.ts does). */
function decode(path: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path, '-f', 's16le', '-ac', '1', '-ar', String(MIC_SAMPLE_RATE), '-']);
    const chunks: Buffer[] = [];
    let err = '';
    ff.stdout.on('data', (b: Buffer) => chunks.push(b));
    ff.stderr.on('data', (b: Buffer) => {
      err += b.toString();
    });
    ff.on('error', (e) => reject(new Error(`ffmpeg didn't start: ${e.message}`)));
    ff.on('close', (code) => (code === 0 ? resolve(new Uint8Array(Buffer.concat(chunks))) : reject(new Error(`ffmpeg exited ${code} on ${path}: ${err.trim()}`))));
  });
}

/** Pushes `pcm` into the turn in 20 ms frames at real-time pace, as a held push-to-talk would. */
async function stream(turn: SttTurn, pcm: Uint8Array): Promise<void> {
  const frameBytes = (MIC_SAMPLE_RATE * 2 * FRAME_MS) / 1000;
  const t0 = performance.now();
  for (let off = 0, n = 0; off < pcm.length; off += frameBytes, n++) {
    turn.push(pcm.subarray(off, Math.min(off + frameBytes, pcm.length)));
    const due = t0 + (n + 1) * FRAME_MS;
    await new Promise((r) => setTimeout(r, Math.max(0, due - performance.now())));
  }
}

function expectedOf(line: Line): Transmission | null {
  if (line.expected === null) return null;
  const r = parseTerse(line.expected);
  if (!r.ok || r.command.type !== 'transmission') throw new Error(`line ${line.num}: expected '${line.expected}' isn't a transmission`);
  return r.command;
}

interface Row {
  line: Line;
  heard: string;
  answer: string;
  score: LineScore | null;
  sttMs: number;
  interpMs: number;
  totalMs: number;
  newConnection: boolean;
  usd: number;
}

const ms = (v: number | null) => (v === null ? '-' : `${Math.round(v)} ms`);
const pct = (n: number, of: number) => (of === 0 ? 'n/a' : `${((100 * n) / of).toFixed(1)}% (${n}/${of})`);

function report(rows: readonly Row[], meter: SpendMeter, io: Io): void {
  io.log('| line | exact | heard (Nova-3) | answer | expected | stt | interp | stt+interp | new conn |');
  io.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const exact = r.score === null ? 'unscored' : r.score.exact ? 'yes' : 'NO';
    io.log(`| ${r.line.num} | ${exact} | ${r.heard} | ${r.answer} | ${r.line.refusal !== undefined ? 'refusal (not understood)' : (r.line.expected ?? '-')} | ${Math.round(r.sttMs)} | ${Math.round(r.interpMs)} | ${Math.round(r.totalMs)} | ${r.newConnection ? 'yes' : 'no'} |`);
  }
  const misses = rows.filter((r) => r.score !== null && !r.score.exact);
  if (misses.length > 0) {
    io.log('\nMisses, with the Phase 0 context this line lost (fixture.ts `dropped`):');
    for (const r of misses) io.log(`- ${r.line.num}: ${r.line.dropped.length === 0 ? 'nothing dropped for its addressee' : r.line.dropped.join('; ')}`);
  }
  const scores = rows.flatMap((r) => (r.score === null ? [] : [r.score]));
  const t = tally(scores);
  io.log(`\nExact match: ${pct(t.exact, t.lines)}. Valid answers: ${pct(t.valid, t.lines)}. Phase 0's Nova-3 replay: 31-32 of 33 per combination; 2.9's bar is within 3 lines of 31.`);
  io.log('\nPer field (correct / lines where the expected or the answer has it):');
  for (const f of FIELDS) io.log(`  ${FIELD_LABELS[f].padEnd(18)} ${pct(t.fields[f].correct, t.fields[f].of)}`);
  io.log('\nLatency, nearest rank (n / median / p95):');
  for (const [label, values] of [
    ['speech-to-text, end of audio to final transcript', rows.map((r) => r.sttMs)],
    ['interpreter', rows.map((r) => r.interpMs)],
    ['the two together', rows.map((r) => r.totalMs)],
  ] as const) {
    const s = stageStats(values);
    io.log(`  ${label.padEnd(50)} ${String(s.n).padStart(3)} / ${ms(s.median)} / ${ms(s.p95)}`);
  }
  io.log(`\nInterpreter requests on a new connection: ${rows.filter((r) => r.newConnection).length} of ${rows.length}.`);
  io.log(`This run spent $${meter.spent.toFixed(4)} (cap $${meter.capUsd}; list prices, src/server/spend.ts).`);
}

/** The CLI: returns the exit code. */
export async function main(argv: readonly string[], io: Io): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        audio: { type: 'string' },
        'max-spend': { type: 'string', default: '0.25' },
        variant: { type: 'string', default: DEFAULT_VARIANT },
        'dry-run': { type: 'boolean', default: false },
      },
    }));
  } catch (e) {
    io.error(`voice-regression: ${(e as Error).message}`);
    return 1;
  }
  const dryRun = values['dry-run'];
  const variant = VARIANTS[values.variant];
  if (variant === undefined) {
    io.error(`voice-regression: no variant '${values.variant}'; there are: ${Object.keys(VARIANTS).join(', ')}`);
    return 1;
  }
  let meter: SpendMeter;
  try {
    meter = new SpendMeter(Number(values['max-spend']));
  } catch (e) {
    io.error(`voice-regression: ${(e as Error).message}`);
    return 1;
  }

  // Before anything paid: the recordings. They're gitignored, so only the checkout Q recorded in
  // has them; a git worktree has none.
  const audioDir = values.audio;
  if (audioDir === undefined && !dryRun) {
    io.error(`voice-regression: --audio <dir> is required: Phase 0's recordings are gitignored, so they're only in the main checkout's ${AUDIO_REL} (here: ${mainCheckoutAudio()}). Nothing was sent to any provider.`);
    return 1;
  }
  const pcm = new Map<string, Uint8Array>();
  if (audioDir !== undefined) {
    const missing = LINES.map((l) => join(audioDir, `${l.num}.webm`)).filter((p) => !existsSync(p) || !statSync(p).isFile());
    if (missing.length > 0) {
      io.error(`voice-regression: ${missing.length} of ${LINES.length} recordings missing in ${audioDir} (first: ${missing[0]}). Pass the main checkout's ${AUDIO_REL} (here: ${mainCheckoutAudio()}). Nothing was sent to any provider.`);
      return 1;
    }
    try {
      for (const l of LINES) pcm.set(l.num, await decode(join(audioDir, `${l.num}.webm`)));
    } catch (e) {
      io.error(`voice-regression: ${(e as Error).message}. Nothing was sent to any provider.`);
      return 1;
    }
  }

  const read = (name: string): unknown => JSON.parse(readFileSync(join(ROOT, 'data', 'airports', name), 'utf8'));
  const airport = loadAirport(read('KJFK.json'), read('KJFK.overrides.json'));
  const index = indexAirport(airport);
  const prompt = variant.prompt(airport);
  const hints = sttHints(airport);
  const lines = LINES.map((line) => ({ line, expected: expectedOf(line), situation: lineSituation(index, line) }));
  const audioSeconds = [...pcm.values()].reduce((s, p) => s + p.length / 2 / MIC_SAMPLE_RATE, 0);
  io.log(`voice-regression: variant ${values.variant} (${variant.description}); ${lines.length} lines, ${lines.filter((l) => l.expected !== null || l.line.refusal !== undefined).length} scored; static prompt ${prompt.length} chars; ${hints.length} speech-to-text hints${pcm.size > 0 ? `; ${audioSeconds.toFixed(1)} s of audio` : ''}`);

  if (dryRun) {
    io.log(`\nspeech-to-text hints (Nova-3 keyterms): ${hints.join(', ')}`);
    io.log(`\nstatic prompt (the same on every request):\n${prompt}\n`);
    for (const { line, situation } of lines) {
      io.log(`line ${line.num}: Q said "${line.say}"`);
      io.log(`  expected: ${line.refusal !== undefined ? `refusal, not understood (the script's ${line.refusal.scriptExpected} uses ${line.refusal.nonexistent}, not a KJFK taxiway)` : (line.expected ?? 'unscored')}${line.dropped.length > 0 ? `; dropped from Phase 0's context: ${line.dropped.join('; ')}` : ''}`);
      io.log(`  context, then: Transcript: "<Nova-3's transcript of ${line.num}.webm>"`);
      io.log(`${situation.context}\n`);
    }
    io.log(`dry run: no provider was called.${pcm.size > 0 ? ' Every recording decoded.' : ''}`);
    return 0;
  }

  let stt;
  let interpreter;
  try {
    const env = readEnvFile(io.envPath ?? join(ROOT, '.env.local'));
    stt = deepgramStt({ key: requireKey(env, 'DEEPGRAM_API_KEY') });
    interpreter = variant.interpreter(requireKey(env, variant.keyVar));
  } catch (e) {
    io.error(`voice-regression: ${(e as Error).message}. Nothing was sent to any provider.`);
    return 1;
  }
  trackConnections();
  // Keep the HTTPS connections warm between lines, as the voice server does (warm.ts).
  const warmer = new Warmer();
  warmer.start();
  const rows: Row[] = [];
  let failed = false;
  try {
    const warmHeld = meter.reserve(CEILING_USD.interpret, 'warm-up interpreter call');
    const warm = await interpreter.interpret({ prompt: 'Reply with the single word: ready.', context: 'Warm-up.', transcript: 'warm-up', schema: null });
    meter.settle(warmHeld, warm.usd);
    io.log(`interpreter warm-up: ${Math.round(warm.ms)} ms\n`);
    for (const { line, expected, situation } of lines) {
      const audio = pcm.get(line.num)!;
      const sttHeld = meter.reserve(novaUsd((audio.length / 2 / MIC_SAMPLE_RATE) * 1000), `speech-to-text of line ${line.num}`);
      const turn = stt.startTurn({ hints });
      await stream(turn, audio);
      const released = performance.now();
      const heard = await turn.finish();
      meter.settle(sttHeld, heard.usd);
      const interpHeld = meter.reserve(CEILING_USD.interpret, `interpreter call for line ${line.num}`);
      const result = await interpreter.interpret({ prompt, context: situation.context, transcript: heard.transcript, schema: variant.schema });
      meter.settle(interpHeld, result.usd);
      const answer = variant.read(result.text, situation.onFrequency, airport);
      const totalMs = performance.now() - released;
      rows.push({
        line,
        heard: heard.transcript,
        answer: answer.ok ? answer.terse : `not understood (${answer.reason})`,
        score: line.refusal !== undefined ? scoreRefusal(answer.ok ? answer.command : null) : expected === null ? null : scoreLine(expected, answer.ok ? answer.command : null),
        sttMs: heard.finalMs,
        interpMs: result.ms,
        totalMs,
        newConnection: result.newConnection,
        usd: heard.usd + result.usd,
      });
      io.log(`line ${line.num}: ${rows[rows.length - 1]!.answer}`);
    }
  } catch (e) {
    failed = true;
    io.error(`\nvoice-regression: stopped after ${rows.length} of ${lines.length} lines: ${(e as Error).message}`);
  } finally {
    warmer.stop();
  }
  io.log('');
  report(rows, meter, io);
  return failed ? 1 : 0;
}
