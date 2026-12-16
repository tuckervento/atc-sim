// The pacing probe (Phase 3 PLAN, 3D.2): where the gaps Q hears mid-line come from.
//
//   npm run voice-pacing-probe -- [--max-spend 0.3]        paid: says LINES in every voice
//   npm run voice-pacing-probe -- --analyse                free: analyses the last run again
//   npm run voice-pacing-probe -- --variant hyphen          paid: only the lines the variant changes,
//                                                           compared in (e) with the as-is run
//
// Starts the server in-process and connects over the real protocol, as smoke.ts does, then says
// each line in each voice, one at a time, recording when each chunk of audio arrived (ms after the
// request) and how long it was. The browser hears the same stream over the same socket.
//
// Two explanations it tells apart:
// - underruns: the sink (radio-audio.ts) plays a readback as its first chunk comes, so a chunk that
//   comes after the audio before it ran out leaves silence wherever it falls. playTrace replays
//   each trace through the sink's scheduling: gaps today, and with a prebuffer of 0–800 ms.
// - the voice's own pauses: silences of 250 ms or more inside the audio.
//
// Writes spikes/voice-loop/results/pacing/traces.json (the arrivals) and summary.txt, and per line
// two WAVs in spikes/voice-loop/samples/pacing/ (gitignored): as generated, and as today's sink
// would have played it, gaps in. About 60 speak requests, ~$0.15.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';
import { decodeAudio, VOICE_SAMPLE_RATE, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import { pauseCap } from '../voice/pause-cap.ts';
import { VOICES } from '../voice/voices.ts';
import { cloudServices, warmUp } from './cloud.ts';
import { playTrace, silences, type Arrival } from './pacing.ts';
import { startServer } from './server.ts';
import { memorySessionLogs } from './session-log.ts';
import { SpendMeter } from './spend.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RESULTS = join(ROOT, 'spikes', 'voice-loop', 'results', 'pacing');
const AUDIO = join(ROOT, 'spikes', 'voice-loop', 'samples', 'pacing');
/** The sink's LEAD_S (radio-audio.ts). */
const LEAD_MS = 5;
const PREBUFFERS_MS = [0, 100, 200, 300, 400, 500, 600, 800];
const SILENCE_MS = 250;
/** The pause cap tried in (d) (src/voice/pause-cap.ts). */
const CAP_MS = 150;

/** Lines from Q's sessions (voice-logs/), mostly readbacks: runway names, callsign numbers, a taxi route. */
const LINES = [
  'Cross three one right, KLM ninety-nine ninety-three heavy.',
  'Zulu to three one left, Finnair seventy-eight oh nine heavy.',
  'Taxi three one left via Golf, WestJet thirty-five seventy-one.',
  'Right on Alpha, Golf, Zulu to three one left, JetBlue thirty-five oh two.',
  'Crossing three one right, contact ramp, Aeromexico sixty-two seventy-one.',
  'Ground, JetBlue fifty-two eleven, clear of three one left at Mike Delta.',
  'Cross four left, Dynasty ninety-five oh seven heavy.',
  'Taxi runway three one left via Kilo Foxtrot, Alpha, Juliet, Zulu, Singapore seventy seventy-two heavy.',
  'Hotel, Zulu to three one left, KLM eighteen twenty-seven heavy.',
  "Ground, Iberia seven forty-three heavy, out of the ramp on Tango Alpha, ready to taxi, we've got a one four one three release.",
];

/** Text variants to try against the lines as the game writes them. */
const VARIANTS = {
  'as-is': (text: string) => text,
  // "three one left" → "three-one left": a runway's two digits as one word.
  hyphen: (text: string) => text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine) (zero|one|two|three|four|five|six|seven|eight|nine)(?= (left|right|center)\b)/g, '$1-$2'),
} as const;
type Variant = keyof typeof VARIANTS;

interface Trace {
  voice: string;
  provider: string;
  n: number;
  text: string;
  /** The speak-end, ms after the request. */
  endMs: number;
  arrivals: Arrival[];
}

const { values } = parseArgs({ options: { 'max-spend': { type: 'string', default: '0.3' }, analyse: { type: 'boolean', default: false }, variant: { type: 'string', default: 'as-is' } } });
if (!(values.variant in VARIANTS)) throw new Error(`no variant ${JSON.stringify(values.variant)}; the variants are ${Object.keys(VARIANTS).join(', ')}`);
const variant = values.variant as Variant;
/** The as-is run keeps its first names (traces.json, <voice>-<n>-…); a variant's are prefixed. */
const prefix = (v: Variant) => (v === 'as-is' ? '' : `${v}-`);
const tracesFile = (v: Variant) => join(RESULTS, `${prefix(v)}traces.json`);
const wavName = (t: Pick<Trace, 'voice' | 'n'>, kind: 'generated' | 'as-played' | 'capped', v: Variant = variant) => join(AUDIO, `${prefix(v)}${t.voice}-${String(t.n).padStart(2, '0')}-${kind}.wav`);

/** A 16-bit mono WAV. */
function wav(pcm: Int16Array, rate: number): Buffer {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** The samples of a WAV this probe wrote. */
function readWav(path: string): Int16Array {
  const b = readFileSync(path);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 36, 40) !== 'data') throw new Error(`${path}: not a WAV this probe wrote`);
  const data = b.subarray(44);
  return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
}

/** The line through the pause cap, chunk by chunk as it arrived. */
function capped(pcm: Int16Array, arrivals: readonly Arrival[]): Int16Array {
  const cap = pauseCap(CAP_MS, VOICE_SAMPLE_RATE);
  const parts: number[] = [];
  let from = 0;
  for (const a of arrivals) {
    const chunk = Float32Array.from(pcm.subarray(from, from + a.samples), (x) => x / 0x8000);
    from += a.samples;
    for (const x of cap(chunk)) parts.push(Math.round(x * 0x8000));
  }
  return Int16Array.from(parts);
}

/** The line as the sink would have played it: each chunk at its start, silence between. */
function asPlayed(pcm: Int16Array, arrivals: readonly Arrival[], starts: readonly number[]): Int16Array {
  const first = starts[0] as number;
  const last = arrivals.length - 1;
  const total = Math.ceil((((starts[last] as number) - first) / 1000) * VOICE_SAMPLE_RATE) + (arrivals[last] as Arrival).samples;
  const out = new Int16Array(total);
  let from = 0;
  arrivals.forEach((a, i) => {
    const at = Math.round((((starts[i] as number) - first) / 1000) * VOICE_SAMPLE_RATE);
    out.set(pcm.subarray(from, from + a.samples), at);
    from += a.samples;
  });
  return out;
}

async function record(): Promise<{ traces: Trace[]; spent: number }> {
  const meter = new SpendMeter(Number(values['max-spend']));
  const cloud = cloudServices();
  console.log('pacing: warming up');
  await warmUp(cloud.services, meter, (line) => console.log(line));
  const server = await startServer({ services: cloud.services, budget: meter, keys: cloud.keys, port: 0, openLog: memorySessionLogs().open });
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  /** The request in flight: its arrivals, and what to call at its end. */
  let current: { id: number; sentAt: number; arrivals: Arrival[]; pcm: Int16Array[]; done: (endMs: number) => void; fail: (e: Error) => void } | null = null;
  ws.on('message', (data, isBinary) => {
    const at = performance.now();
    const bytes = data instanceof Buffer ? data : Buffer.concat(data as Buffer[]);
    if (current === null) return;
    if (isBinary) {
      const f = decodeAudio(new Uint8Array(bytes));
      if (f.id !== current.id) return;
      const copy = new Uint8Array(f.pcm);
      current.pcm.push(new Int16Array(copy.buffer, 0, copy.length / 2));
      current.arrivals.push({ atMs: at - current.sentAt, samples: copy.length / 2 });
      return;
    }
    const m = JSON.parse(bytes.toString('utf8')) as ServerMessage;
    if (!('id' in m) || m.id !== current.id) return;
    if (m.type === 'error') current.fail(new Error(`${m.where}: ${m.message}`));
    if (m.type === 'speak-end') current.done(at - current.sentAt);
  });
  const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
  mkdirSync(AUDIO, { recursive: true });
  const traces: Trace[] = [];
  let id = 100;
  try {
    for (const voice of VOICES) {
      for (const [i, line] of LINES.entries()) {
        const text = VARIANTS[variant](line);
        if (variant !== 'as-is' && text === line) continue; // unchanged: the as-is run has it
        const req = { id: ++id, sentAt: 0, arrivals: [] as Arrival[], pcm: [] as Int16Array[] };
        const endMs = await new Promise<number>((done, fail) => {
          current = { ...req, done, fail };
          req.sentAt = current.sentAt = performance.now();
          send({ type: 'speak', id: req.id, voice: voice.name, text });
        });
        current = null;
        const t: Trace = { voice: voice.name, provider: voice.provider, n: i + 1, text, endMs, arrivals: req.arrivals };
        if (t.arrivals.length === 0) throw new Error(`${voice.name} sent no audio for line ${t.n}`);
        traces.push(t);
        const pcm = new Int16Array(req.pcm.reduce((n, c) => n + c.length, 0));
        req.pcm.reduce((off, c) => (pcm.set(c, off), off + c.length), 0);
        writeFileSync(wavName(t, 'generated'), wav(pcm, VOICE_SAMPLE_RATE));
        process.stdout.write(`  ${voice.name} ${t.n}: ${t.arrivals.length} chunks, ${Math.round(endMs)} ms\n`);
      }
    }
  } finally {
    ws.close();
    await server.close();
    cloud.close();
  }
  return { traces, spent: meter.spent };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)] ?? Number.NaN;
}

function analyse(traces: Trace[]): string {
  const out: string[] = [];
  const voices = [...new Set(traces.map((t) => t.voice))];
  out.push(`Pacing probe: ${traces.length} lines, ${voices.length} voices. Times are ms after the request.`, '');

  out.push("(a) Gaps as today's sink plays a readback on a clear frequency (prebuffer 0):");
  out.push(`${'voice'.padEnd(10)}${'lines w/ gap'.padStart(13)}${'gaps'.padStart(6)}${'total ms'.padStart(10)}${'max ms'.padStart(8)}${'chunks'.padStart(8)}${'first ms'.padStart(10)}${'end ms'.padStart(8)}`);
  for (const v of voices) {
    const ts = traces.filter((t) => t.voice === v);
    const ps = ts.map((t) => playTrace(t.arrivals, t.endMs, { rate: VOICE_SAMPLE_RATE, leadMs: LEAD_MS, prebufferMs: 0 }));
    const maxGap = Math.max(...ts.map((t, i) => maxGapOf(t, ps[i] as ReturnType<typeof playTrace>)));
    out.push(
      `${v.padEnd(10)}${`${ps.filter((p) => p.gaps > 0).length} of ${ts.length}`.padStart(13)}${String(ps.reduce((n, p) => n + p.gaps, 0)).padStart(6)}${String(Math.round(ps.reduce((n, p) => n + p.gapMs, 0))).padStart(10)}${String(Math.round(maxGap)).padStart(8)}` +
        `${String(median(ts.map((t) => t.arrivals.length))).padStart(8)}${String(Math.round(median(ts.map((t) => t.arrivals[0]?.atMs ?? 0)))).padStart(10)}${String(Math.round(median(ts.map((t) => t.endMs)))).padStart(8)}`,
    );
  }
  out.push('  (chunks, first ms, end ms: medians per line)', '');

  out.push(`(b) Silences of ${SILENCE_MS} ms or more inside the audio as generated (the voice's own pauses):`);
  for (const v of voices) {
    const found: string[] = [];
    for (const t of traces.filter((x) => x.voice === v)) {
      const pcm = readWav(wavName(t, 'generated'));
      const lenMs = (pcm.length / VOICE_SAMPLE_RATE) * 1000;
      const words = t.text.split(' ');
      for (const s of silences(pcm, VOICE_SAMPLE_RATE, { minMs: SILENCE_MS })) {
        // Where in the text, by time: rough (words aren't equally long).
        const w = Math.min(words.length - 1, Math.floor((s.startMs / lenMs) * words.length));
        found.push(`line ${t.n} at ${s.startMs} ms, ${s.endMs - s.startMs} ms, near "${words.slice(Math.max(0, w - 1), w + 2).join(' ')}"`);
      }
    }
    out.push(`  ${v}: ${found.length === 0 ? 'none' : `${found.length}`}`, ...found.map((f) => `    ${f}`));
  }
  out.push('');

  out.push(`(d) Through the pause cap (${CAP_MS} ms): silences of ${SILENCE_MS} ms or more left, and the lines' length:`);
  for (const v of voices) {
    let left = 0;
    let before = 0;
    let after = 0;
    for (const t of traces.filter((x) => x.voice === v)) {
      const gen = readWav(wavName(t, 'generated'));
      const cut = readWav(wavName(t, 'capped'));
      left += silences(cut, VOICE_SAMPLE_RATE, { minMs: SILENCE_MS }).length;
      before += gen.length / VOICE_SAMPLE_RATE;
      after += cut.length / VOICE_SAMPLE_RATE;
    }
    out.push(`  ${v.padEnd(10)} silences left ${left}; ${before.toFixed(1)} s → ${after.toFixed(1)} s (${(((after - before) / before) * 100).toFixed(0)}%)`);
  }
  out.push('');

  out.push('(c) With a prebuffer (start once that much audio is in hand, or the stream ended), by provider:');
  out.push(`${'provider'.padEnd(11)}${'prebuffer'.padStart(10)}${'lines w/ gap'.padStart(13)}${'total gap ms'.padStart(13)}${'added first-audio ms: median'.padStart(30)}${'max'.padStart(6)}`);
  for (const provider of [...new Set(traces.map((t) => t.provider))]) {
    const ts = traces.filter((t) => t.provider === provider);
    const base = ts.map((t) => playTrace(t.arrivals, t.endMs, { rate: VOICE_SAMPLE_RATE, leadMs: LEAD_MS, prebufferMs: 0 }).firstAudioMs);
    for (const b of PREBUFFERS_MS) {
      const ps = ts.map((t) => playTrace(t.arrivals, t.endMs, { rate: VOICE_SAMPLE_RATE, leadMs: LEAD_MS, prebufferMs: b }));
      const added = ps.map((p, i) => p.firstAudioMs - (base[i] as number));
      out.push(
        `${provider.padEnd(11)}${String(b).padStart(10)}${`${ps.filter((p) => p.gaps > 0).length} of ${ts.length}`.padStart(13)}${String(Math.round(ps.reduce((n, p) => n + p.gapMs, 0))).padStart(13)}${String(Math.round(median(added))).padStart(30)}${String(Math.round(Math.max(...added))).padStart(6)}`,
      );
    }
  }
  if (variant !== 'as-is') {
    out.push('', `(e) ${variant} against as-is: silences of ${SILENCE_MS} ms or more inside the audio, the same lines (one take each: noisy):`);
    const asIs = JSON.parse(readFileSync(tracesFile('as-is'), 'utf8')) as Trace[];
    const count = (t: Trace, v: Variant) => silences(readWav(wavName(t, 'generated', v)), VOICE_SAMPLE_RATE, { minMs: SILENCE_MS }).length;
    const len = (t: Trace, v: Variant) => readWav(wavName(t, 'generated', v)).length / VOICE_SAMPLE_RATE;
    for (const v of voices) {
      const ts = traces.filter((t) => t.voice === v);
      const base = ts.map((t) => asIs.find((a) => a.voice === v && a.n === t.n) ?? fail(`as-is has no ${v} line ${t.n}`));
      const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
      out.push(
        `  ${v.padEnd(10)} as-is ${sum(base.map((t) => count(t, 'as-is')))}, ${variant} ${sum(ts.map((t) => count(t, variant)))}; length ${sum(base.map((t) => len(t, 'as-is'))).toFixed(1)} s → ${sum(ts.map((t) => len(t, variant))).toFixed(1)} s`,
      );
    }
  }
  return out.join('\n');
}

function fail(message: string): never {
  throw new Error(message);
}

/** The longest single gap in a play. */
function maxGapOf(t: Trace, p: ReturnType<typeof playTrace>): number {
  let max = 0;
  for (let i = 1; i < t.arrivals.length; i++) {
    const due = (p.starts[i - 1] as number) + ((t.arrivals[i - 1] as Arrival).samples / VOICE_SAMPLE_RATE) * 1000;
    max = Math.max(max, (p.starts[i] as number) - due);
  }
  return max;
}

let traces: Trace[];
if (values.analyse) traces = JSON.parse(readFileSync(tracesFile(variant), 'utf8')) as Trace[];
else {
  const run = await record();
  traces = run.traces;
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(tracesFile(variant), `${JSON.stringify(traces)}\n`);
  console.log(`\npacing: spent $${run.spent.toFixed(4)} (estimated at list prices)`);
}
for (const t of traces) {
  const p = playTrace(t.arrivals, t.endMs, { rate: VOICE_SAMPLE_RATE, leadMs: LEAD_MS, prebufferMs: 0 });
  const gen = readWav(wavName(t, 'generated'));
  writeFileSync(wavName(t, 'as-played'), wav(asPlayed(gen, t.arrivals, p.starts), VOICE_SAMPLE_RATE));
  writeFileSync(wavName(t, 'capped'), wav(capped(gen, t.arrivals), VOICE_SAMPLE_RATE));
}
const summary = analyse(traces);
writeFileSync(join(RESULTS, `${prefix(variant)}summary.txt`), `${summary}\n`);
console.log(`\n${summary}`);
process.exit(0);
