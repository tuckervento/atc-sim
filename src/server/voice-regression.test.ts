// The voice regression tool (tools/voice-regression/, Phase 2 PLAN 2.9): its fixture, and its
// dry run. Here because vitest runs src/ only; this file is a test, so it may load KJFK (the
// airport-agnostic rule covers the code in src/voice and src/server, not their tests).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// No socket may open: Deepgram's (ws-session.ts) and every other WebSocket go through 'ws'.
const sockets = vi.hoisted(() => ({ opened: 0 }));
vi.mock('ws', () => {
  class NoSocket {
    constructor() {
      sockets.opened++;
      throw new Error('a test opened a WebSocket');
    }
  }
  return { default: NoSocket, WebSocket: NoSocket, WebSocketServer: NoSocket };
});
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { LINES } from '../../tools/voice-regression/fixture.ts';
import { main } from '../../tools/voice-regression/run.ts';
import { lineSituation } from '../../tools/voice-regression/situation.ts';
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { parseTerse } from '../sim/terse.ts';

const ROOT = join(import.meta.dirname, '..', '..');

/** script.md's entries, `### NN` to the next heading, fenced blocks skipped: `say` and `expected`. */
function scriptLines(): Map<string, { say: string; expected: string }> {
  const text = readFileSync(join(ROOT, 'spikes', 'voice-loop', 'test-set', 'script.md'), 'utf8').replace(/```[\s\S]*?```/g, '');
  const out = new Map<string, { say: string; expected: string }>();
  for (const m of text.matchAll(/^### (\d\d)\n([\s\S]*?)(?=^#|(?![\s\S]))/gm)) {
    const field = (k: string) => new RegExp(`^- ${k}: (.*)$`, 'm').exec(m[2] ?? '')?.[1] ?? '';
    out.set(m[1] ?? '', { say: field('say'), expected: field('expected') });
  }
  return out;
}

describe('the voice regression fixture', () => {
  it("has script.md's 34 lines, 33 scored, each expected command a transmission that parses", () => {
    expect(LINES.map((l) => l.num)).toEqual(Array.from({ length: 34 }, (_, i) => String(i + 1).padStart(2, '0')));
    const script = scriptLines();
    expect(script.size).toBe(34);
    for (const line of LINES) {
      const s = script.get(line.num);
      expect(line.say, line.num).toBe(s?.say);
      if (line.refusal !== undefined) {
        expect(line.expected, line.num).toBeNull();
        expect(line.refusal.scriptExpected, line.num).toBe(s?.expected);
        continue;
      }
      if (line.expected === null) {
        expect(s?.expected, line.num).toMatch(/^UNSCORED/);
        continue;
      }
      expect(line.expected, line.num).toBe(s?.expected);
      const parsed = parseTerse(line.expected);
      expect(parsed.ok && parsed.command.type, line.num).toBe('transmission');
    }
    expect(LINES.filter((l) => l.expected !== null || l.refusal !== undefined)).toHaveLength(33);
  });

  it("scores lines 21 and 22 as refusals, because the taxiways their scripts name aren't KJFK's", () => {
    const airport = loadAirport(kjfkBase, kjfkOverrides);
    const names = new Set(airport.edges.map((e) => e.name));
    const refusals = LINES.filter((l) => l.refusal !== undefined);
    expect(refusals.map((l) => [l.num, l.refusal?.nonexistent])).toEqual([['21', 'KC'], ['22', 'KK']]);
    for (const l of refusals) expect(names.has(l.refusal!.nonexistent), l.refusal!.nonexistent).toBe(false);
  });

  it("builds every line's situation at KJFK: all 22 flights on frequency, the addressee among them, its state laid over", () => {
    const airport = loadAirport(kjfkBase, kjfkOverrides);
    const index = indexAirport(airport);
    for (const line of LINES) {
      const s = lineSituation(index, line);
      expect(s.onFrequency.size, line.num).toBe(22);
      const parsed = line.expected === null ? null : parseTerse(line.expected);
      const callsign = parsed?.ok && parsed.command.type === 'transmission' ? parsed.command.callsign : null;
      if (callsign !== null) expect(s.onFrequency.has(callsign), `${line.num} ${callsign}`).toBe(true);
    }
    const l17 = lineSituation(index, LINES[16]!).context;
    expect(l17).toContain('- DAL4 "Delta four" A321, departure. Status: holding short on KE. Clearance: taxi to runway 31L via A, right on KE, hold short of runway 31R. Last pilot transmission: "Holding short three one right, Delta four."');
    expect(lineSituation(index, LINES[0]!).context).toContain('- DAL40 "Delta forty heavy" B763, arrival.');
  });
});

describe('the voice regression tool', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Runs the CLI with stubbed fetch, keys at a path that doesn't exist, and its output captured. */
  async function run(argv: string[]): Promise<{ code: number; out: string; fetches: number }> {
    const fetchStub = vi.fn(() => Promise.reject(new Error('a test called fetch')));
    vi.stubGlobal('fetch', fetchStub);
    const lines: string[] = [];
    const before = sockets.opened;
    const code = await main(argv, { log: (s) => lines.push(s), error: (s) => lines.push(s), envPath: join(ROOT, 'no-such-dir', '.env.local') });
    expect(sockets.opened - before, 'WebSockets opened').toBe(0);
    return { code, out: lines.join('\n'), fetches: fetchStub.mock.calls.length };
  }

  it("dry run: prints every line's context and the static prompt, with no provider call", async () => {
    const r = await run(['--dry-run']);
    expect(r.code).toBe(0);
    expect(r.fetches).toBe(0);
    for (const line of LINES) expect(r.out).toContain(`line ${line.num}:`);
    expect(r.out).toContain('## The airport\'s names');
    expect(r.out).toContain('- DAL4 "Delta four" A321, departure.');
  });

  it('dry run of the terse variant (2.10): its own prompt, with the checklist, and no provider call', async () => {
    const r = await run(['--dry-run', '--variant', 'terse']);
    expect(r.code).toBe(0);
    expect(r.fetches).toBe(0);
    expect(r.out).toContain('variant terse');
    expect(r.out).toContain('## Before you answer, check the syntax');
  });

  it('refuses to start without --audio, or with a recording missing, naming where they are, before anything paid', async () => {
    const none = await run([]);
    expect(none.code).toBe(1);
    expect(none.fetches).toBe(0);
    expect(none.out).toMatch(/--audio <dir> is required.*main checkout's spikes\/voice-loop\/test-set\/audio\//);
    // The fixture's folder has no recordings in it.
    const empty = await run(['--audio', join(ROOT, 'tools', 'voice-regression')]);
    expect(empty.code).toBe(1);
    expect(empty.fetches).toBe(0);
    expect(empty.out).toMatch(/34 of 34 recordings missing/);
  });
});
