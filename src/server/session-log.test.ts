// The session log on disk holds text only (PRD §6.1): a whole session through the server, with
// the player's audio going up and the voices' audio coming down, leaves no audio in the file.

import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { encodeAudio, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import type { LineRow, TransmissionRow } from '../voice/session-log.ts';
import { startServer, type RunningServer } from './server.ts';
import type { Services } from './services.ts';
import { fileSessionLogs } from './session-log.ts';
import { SpendMeter } from './spend.ts';

/** Fake services that move real-sized audio: 1 s of mic audio is taken, and each line comes back as 0.5 s of voice. */
const services: Services = {
  stt: {
    startTurn: () => ({
      ready: Promise.resolve(),
      push: () => undefined,
      finish: async () => ({ transcript: 'delta four hold position', connectMs: 300, readyBeforeRelease: true, finalMs: 120, audioMs: 1000, usd: 0.00015 }),
      cancel: () => undefined,
    }),
  },
  interpreter: { interpret: async () => ({ text: '{"ok":true}', ms: 1400, serverMs: 1200, newConnection: false, usd: 0.0001 }) },
  voices: Object.fromEntries(
    (['cartesia', 'elevenlabs'] as const).map((p) => [
      p,
      {
        async speak({ text }: { text: string }, onPcm: (pcm: Uint8Array) => void) {
          for (let i = 0; i < 10; i++) onPcm(new Uint8Array(2400).map((_, j) => (i * 31 + j * 7) & 0xff));
          return { firstByteMs: 150, ms: 600, chars: text.length, usd: 0.0003 };
        },
      },
    ]),
  ) as Services['voices'],
};

const transmission: TransmissionRow = {
  kind: 'transmission',
  n: 1,
  heard: 'delta four hold position',
  callsign: 'DAL4',
  command: 'DAL4 hold',
  notUnderstood: null,
  answer: [{ event: 'command-applied', text: null }],
  readback: 'Holding position, Delta four.',
  voice: 'Rob',
  releasedAt: 1000,
  from: 1000,
  firstSample: 2800,
  endToEndMs: 1800,
  pipelineMs: 1800,
  stt: { connectMs: 300, readyBeforeRelease: true, finalMs: 120, audioMs: 1000, usd: 0.00015 },
  interpreter: { ms: 1400, serverMs: 1200, newConnection: false, usd: 0.0001 },
  error: null,
  interp: 'json',
};
const line: LineRow = { kind: 'line', clip: 1, speaker: 'pilot', callsign: 'DAL4', voice: 'Rob', text: 'Holding position, Delta four.', start: 2800, end: 4600, cut: null, replayed: false, gaps: 0, gapMs: 0 };

/** Every way audio could hide in a row, for each line of a JSONL file; empty when there's none. */
function audioIn(file: string): string[] {
  const found: string[] = [];
  if (/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(file)) found.push('control characters: binary');
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      if (/[A-Za-z0-9+/]{32,}={0,2}/.test(v)) found.push(`${path}: a run of base64`);
    } else if (Array.isArray(v)) {
      if (v.length > 0 && v.every((x) => typeof x === 'number')) found.push(`${path}: an array of numbers`);
      v.forEach((x, i) => walk(x, `${path}[${i}]`));
    } else if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    }
  };
  file
    .split('\n')
    .filter((l) => l !== '')
    .forEach((l, i) => {
      let row: unknown;
      try {
        row = JSON.parse(l);
      } catch {
        found.push(`row ${i + 1}: not JSON`);
        return;
      }
      walk(row, `row ${i + 1}`);
    });
  return found;
}

let server: RunningServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('the session log on disk', () => {
  it('holds no audio: no binary, no base64, no sample arrays', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'voice-logs-'));
    const logged: string[] = [];
    server = await startServer({ services, budget: new SpendMeter(5), keys: [], port: 0, openLog: fileSessionLogs(dir), log: (l) => logged.push(l) });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    const received: ServerMessage[] = [];
    const waiters: Array<() => void> = [];
    ws.on('message', (data, isBinary) => {
      if (!isBinary) received.push(JSON.parse(String(data)) as ServerMessage);
      for (const w of waiters) w();
    });
    await new Promise<void>((resolve) => ws.once('open', () => resolve()));
    const next = (type: ServerMessage['type'], id: number) =>
      new Promise<void>((resolve) => {
        const check = () => {
          if (received.some((m) => m.type === type && 'id' in m && m.id === id)) resolve();
        };
        waiters.push(check);
        check();
      });
    const send = (m: ClientMessage) => ws.send(JSON.stringify(m));

    send({ type: 'stt-start', id: 1, hints: ['Kilo Echo'] });
    for (let i = 0; i < 50; i++) ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: new Uint8Array(640).map((_, j) => (i + j) & 0xff) }));
    send({ type: 'stt-end', id: 1 });
    await next('transcript', 1);
    send({ type: 'interpret', id: 2, prompt: 'P', context: 'C', transcript: 'delta four hold position', schema: null });
    await next('answer', 2);
    send({ type: 'speak', id: 3, voice: 'Rob', text: 'Holding position, Delta four.' });
    await next('speak-end', 3);
    send({ type: 'log', row: transmission });
    send({ type: 'log', row: line });
    send({ type: 'speak', id: 4, voice: 'Gary', text: 'Ground, Delta four, ready.' });
    await next('speak-end', 4);
    ws.close();

    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^session-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.jsonl$/);
    const text = readFileSync(join(dir, files[0] ?? ''), 'utf8');
    const kinds = text
      .trim()
      .split('\n')
      .map((l) => (JSON.parse(l) as { kind: string }).kind);
    expect(kinds).toEqual(['session', 'request', 'request', 'request', 'transmission', 'line', 'request']);
    expect(audioIn(text)).toEqual([]);
    expect(logged).toEqual([`voice-server: a client connected; logging to ${join(dir, files[0] ?? '')}`]);
  });

  it('the check finds audio written as base64, as bytes, or as samples', () => {
    const pcm = new Uint8Array(48).map((_, i) => i * 5);
    const b64 = Buffer.from(pcm).toString('base64');
    expect(audioIn(`${JSON.stringify({ kind: 'line', text: b64 })}\n`)).toEqual(['row 1.text: a run of base64']);
    expect(audioIn(`${JSON.stringify({ kind: 'line', audio: [...pcm] })}\n`)).toEqual(['row 1.audio: an array of numbers']);
    expect(audioIn(`{"kind":"line","text":"${Buffer.from(pcm).toString('latin1').replace(/["\\\n]/g, '')}"}\n`)).toContain('control characters: binary');
  });

  it("stops at a session's limit, keeping what came before it whole", () => {
    const dir = mkdtempSync(join(tmpdir(), 'voice-logs-'));
    const log = fileSessionLogs(dir, { maxSessionBytes: 500, maxTotalBytes: 10_000 })();
    let kept = 0;
    expect(() => {
      for (; kept < 10; kept++) log.write(line);
    }).toThrow("this session's log has reached its limit of 500 bytes");
    const text = readFileSync(log.path as string, 'utf8');
    expect(kept).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(500);
    expect(text.trimEnd().split('\n').map((l) => (JSON.parse(l) as { kind: string }).kind)).toEqual(Array(kept).fill('line'));
    // Another session has its own.
    expect(() => fileSessionLogs(dir, { maxSessionBytes: 500, maxTotalBytes: 10_000 })().write(line)).not.toThrow();
  });

  it('opens no new log once the folder is full, and deletes nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voice-logs-'));
    writeFileSync(join(dir, 'session-old.jsonl'), 'x'.repeat(600));
    writeFileSync(join(dir, 'session-older.jsonl'), 'x'.repeat(399));
    const open = fileSessionLogs(dir, { maxSessionBytes: 500, maxTotalBytes: 1000 });
    expect(() => open().write(line)).not.toThrow();
    const before = readdirSync(dir);
    expect(before).toHaveLength(3);
    expect(open).toThrow(`the session logs in ${dir} have reached their limit of 1000 bytes: fetch and clear some`);
    expect(readdirSync(dir)).toEqual(before);
  });
});
