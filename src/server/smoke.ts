// One paid end-to-end check of the voice server against the real providers (Phase 2 PLAN, 2.1):
//
//   npm run voice-smoke -- [--audio <file>] [--max-spend 0.5]
//
// Starts the server in-process on a free port, connects as a client over the real protocol, then:
// 1. streams one Phase 0 recording (default test-set line 01; ffmpeg decodes it to 16 kHz mono
//    PCM16) at real-time pace through speech-to-text, and prints the transcript
// 2. makes one interpreter call with a tiny prompt and a strict JSON schema
// 3. says one line in each of the six voices, after the warm-up, with its first-byte time
// 4. prints what the run spent
// About $0.01. It's a check that the plumbing and the keys work, not an accuracy measure (that's
// 2.9's regression tool).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';
import { decodeAudio, encodeAudio, MIC_SAMPLE_RATE, VOICE_SAMPLE_RATE, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import { VOICES } from '../voice/voices.ts';
import { cloudServices, warmUp } from './cloud.ts';
import { startServer } from './server.ts';
import { memorySessionLogs } from './session-log.ts';
import { SpendMeter } from './spend.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_AUDIO = join(ROOT, 'spikes', 'voice-loop', 'test-set', 'audio', '01.webm');
/** What Q said in test-set line 01 (spikes/voice-loop/test-set/script.md). */
const LINE_01 = 'Delta four, runway three one left, taxi via Alpha, right on Kilo Echo, hold short of Bravo.';
const FRAME_MS = 20;
/** The phonetic alphabet: a generic hint list, nothing tailored to the recording. */
const HINTS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu'];

const { values } = parseArgs({ options: { audio: { type: 'string', default: DEFAULT_AUDIO }, 'max-spend': { type: 'string', default: '0.5' } } });
const audioPath = values.audio;

// Before anything paid. The recordings are gitignored, so a git worktree doesn't have them; only
// the checkout they were recorded in does.
if (!existsSync(audioPath)) {
  console.error(
    `smoke: no recording at ${audioPath}. Phase 0's recordings are gitignored, so a git worktree has none: pass --audio with the main checkout's copy (spikes/voice-loop/test-set/audio/01.webm there).`,
  );
  process.exit(1);
}

/** The file as PCM16LE mono at 16 kHz, decoded by ffmpeg. */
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
    ff.on('close', (code) => (code === 0 ? resolve(new Uint8Array(Buffer.concat(chunks))) : reject(new Error(`ffmpeg exited ${code}: ${err.trim()}`))));
  });
}

const meter = new SpendMeter(Number(values['max-spend']));
const cloud = cloudServices();
console.log('smoke: warming up (cold first-byte times)');
await warmUp(cloud.services, meter, (line) => console.log(line));
// The smoke isn't a session: its log is kept in memory and dropped.
const server = await startServer({ services: cloud.services, budget: meter, keys: cloud.keys, port: 0, openLog: memorySessionLogs().open });

const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
const received: ServerMessage[] = [];
const audioBytes = new Map<number, number>();
const wakers = new Set<() => void>();
ws.on('message', (data, isBinary) => {
  const bytes = data instanceof Buffer ? data : Buffer.concat(data as Buffer[]);
  if (isBinary) {
    const f = decodeAudio(new Uint8Array(bytes));
    audioBytes.set(f.id, (audioBytes.get(f.id) ?? 0) + f.pcm.length);
  } else received.push(JSON.parse(bytes.toString('utf8')) as ServerMessage);
  for (const w of wakers) w();
});
await new Promise<void>((resolve, reject) => {
  ws.once('open', () => resolve());
  ws.once('error', reject);
});
const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
/** The answer to request `id`: its `type` message, or throws with the server's error. */
function answer<T extends ServerMessage['type']>(type: T, id: number): Promise<Extract<ServerMessage, { type: T }>> {
  return new Promise((resolve, reject) => {
    const check = () => {
      for (const m of received) {
        if (!('id' in m) || m.id !== id) continue;
        if (m.type === 'error') {
          wakers.delete(check);
          reject(new Error(`${m.where}: ${m.message}`));
          return;
        }
        if (m.type === type) {
          wakers.delete(check);
          resolve(m as Extract<ServerMessage, { type: T }>);
          return;
        }
      }
    };
    wakers.add(check);
    check();
  });
}

let failed = false;
try {
  // 1. Speech-to-text, at real-time pace.
  const pcm = await decode(audioPath);
  const frameBytes = (MIC_SAMPLE_RATE * 2 * FRAME_MS) / 1000;
  console.log(`\nsmoke: speech-to-text, ${audioPath.replace(`${ROOT}/`, '')} (${((pcm.length / 2 / MIC_SAMPLE_RATE)).toFixed(1)} s)`);
  send({ type: 'stt-start', id: 1, hints: HINTS });
  const t0 = performance.now();
  for (let off = 0, n = 0; off < pcm.length; off += frameBytes, n++) {
    ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: pcm.subarray(off, Math.min(off + frameBytes, pcm.length)) }));
    const due = t0 + (n + 1) * FRAME_MS;
    await new Promise((r) => setTimeout(r, Math.max(0, due - performance.now())));
  }
  send({ type: 'stt-end', id: 1 });
  const t = await answer('transcript', 1);
  console.log(`  heard:    "${t.text}"`);
  if (basename(audioPath) === '01.webm') console.log(`  Q said:   "${LINE_01}"`);
  console.log(`  connect ${Math.round(t.timings.connectMs)} ms (hidden behind the audio: ${t.timings.readyBeforeRelease}), release to final ${Math.round(t.timings.finalMs)} ms`);

  // 2. The interpreter, strict JSON.
  send({
    type: 'interpret',
    id: 2,
    prompt: 'You are checking a voice server. Answer with ok set to true, and heard set to the transcript, word for word.',
    context: 'A smoke test.',
    transcript: t.text,
    schema: { type: 'object', properties: { ok: { type: 'boolean' }, heard: { type: 'string' } }, required: ['ok', 'heard'], additionalProperties: false },
  });
  const a = await answer('answer', 2);
  console.log(`\nsmoke: interpreter answered ${a.text}`);
  console.log(`  ${Math.round(a.timings.ms)} ms (provider ${a.timings.serverMs ?? '?'} ms), new connection: ${a.timings.newConnection}`);

  // 3. Each voice, warm.
  console.log('\nsmoke: voices (warm)');
  for (const [i, voice] of VOICES.entries()) {
    const id = 10 + i;
    send({ type: 'speak', id, voice: voice.name, text: 'Ground, Delta four, holding short three one left.' });
    const end = await answer('speak-end', id);
    const seconds = (audioBytes.get(id) ?? 0) / 2 / VOICE_SAMPLE_RATE;
    console.log(`  ${voice.name.padEnd(9)} ${voice.provider.padEnd(10)} first byte ${String(Math.round(end.timings.firstByteMs)).padStart(4)} ms, ${seconds.toFixed(1)} s of audio`);
    if (seconds === 0) throw new Error(`${voice.name} sent no audio`);
  }
} catch (err) {
  failed = true;
  console.error(`\nsmoke: FAILED: ${err instanceof Error ? err.message : String(err)}`);
} finally {
  ws.close();
  await server.close();
  cloud.close();
  console.log(`\nsmoke: spent $${meter.spent.toFixed(4)} (estimated at list prices)`);
}
process.exit(failed ? 1 : 0);
