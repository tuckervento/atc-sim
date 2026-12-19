// startVoice's failure paths, under node: WebSocket, window and localStorage are stubbed. Nothing
// here gets as far as the AudioContext, which only a connected server leads to.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import type { Airport } from '../../airport/types.ts';
import { CLOSE, PROTOCOL_VERSION } from '../../voice/protocol.ts';
import type { Clip } from '../../voice/radio.ts';
import { VOICES, voiceNamed } from '../../voice/voices.ts';
import { failedLineRow, startVoice, VOICE_SERVER_URL, type VoiceServer } from './voice-setup.ts';

class StubSocket {
  static last: StubSocket;
  binaryType = 'blob';
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  readonly sent: unknown[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    StubSocket.last = this;
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.closed = true;
  }
}

const airport = {} as Airport;
const hosted: VoiceServer = { url: 'wss://voice.example/ws', password: 'correct horse' };
const local: VoiceServer = { url: VOICE_SERVER_URL, password: null };

let stored: Map<string, string>;
let replaced: unknown[][];

beforeEach(() => {
  stored = new Map([['atc.voicePassword', 'correct horse']]);
  replaced = [];
  vi.stubGlobal('WebSocket', StubSocket);
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    location: { pathname: '/atc-sim/', search: '?airport=KJFK&seed=7&level=busy&radiofx=off' },
    history: { replaceState: (...args: unknown[]) => replaced.push(args) },
  });
});

afterEach(() => vi.unstubAllGlobals());

const closeWith = (code: number) => StubSocket.last.onclose?.({ code } as CloseEvent);

describe('startVoice', () => {
  it('clears the stored password on 4401, and the seed from the URL, so a reload asks again', async () => {
    const starting = startVoice(airport, 7, 'terse', 'on', null, hosted);
    StubSocket.last.onopen?.({} as Event);
    expect(StubSocket.last.sent).toEqual([{ type: 'auth', password: 'correct horse' }]);
    closeWith(CLOSE.badPassword);
    const result = await starting;
    expect(result).toEqual({ on: false, reason: 'wrong voice password. Reload to try again.' });
    expect(stored.has('atc.voicePassword')).toBe(false);
    expect(replaced).toEqual([[null, '', '/atc-sim/?airport=KJFK&level=busy&radiofx=off']]);
  });

  it('keeps the stored password and the URL for any other failure', async () => {
    const starting = startVoice(airport, 7, 'terse', 'on', null, hosted);
    closeWith(CLOSE.full);
    expect(await starting).toEqual({ on: false, reason: 'voice is full right now; playing typed' });
    expect(stored.get('atc.voicePassword')).toBe('correct horse');
    expect(replaced).toEqual([]);
  });

  it("says in plain words, in production, that voice couldn't be reached, with no mention of npm", async () => {
    for (const code of [1006, 4999]) {
      const starting = startVoice(airport, 7, 'terse', 'on', null, hosted);
      closeWith(code);
      const result = await starting;
      expect(result).toEqual({ on: false, reason: "the voice server couldn't be reached, so you're playing typed." });
    }
    const erroring = startVoice(airport, 7, 'terse', 'on', null, hosted);
    StubSocket.last.onerror?.({} as Event);
    expect(await erroring).toMatchObject({ on: false, reason: "the voice server couldn't be reached, so you're playing typed." });
  });

  it('tells a player whose page and server are on different versions to reload', async () => {
    const starting = startVoice(airport, 7, 'terse', 'on', null, hosted);
    StubSocket.last.onmessage?.({ data: JSON.stringify({ type: 'hello', voices: [], protocol: PROTOCOL_VERSION + 1 }) } as MessageEvent);
    expect(await starting).toEqual({ on: false, reason: `the voice server speaks protocol ${PROTOCOL_VERSION + 1} and this page speaks ${PROTOCOL_VERSION}. Reload the page.` });
    expect(stored.get('atc.voicePassword')).toBe('correct horse');
  });

  it("tells a player whose page asks for what the server doesn't take to reload, and keeps the password and the URL (review-fixes 2.5)", async () => {
    const starting = startVoice(loadAirport(testAirport), 7, 'terse', 'on', null, hosted);
    StubSocket.last.onmessage?.({ data: JSON.stringify({ type: 'hello', voices: VOICES.map((v) => v.name), protocol: PROTOCOL_VERSION, hashes: { TEST: 'deadbeef' } }) } as MessageEvent);
    expect(await starting).toEqual({ on: false, reason: 'this page and the voice server are from different versions of the game. Reload the page.' });
    expect(stored.get('atc.voicePassword')).toBe('correct horse');
    expect(replaced).toEqual([]);
  });

  it("keeps the dev build's text for the local server, whatever the failure", async () => {
    const expected = `no voice server at ${VOICE_SERVER_URL} (the voice server closed the connection). Start one with npm run voice-server, then reload.`;
    const starting = startVoice(airport, 7, 'terse', 'on', null, local);
    expect(StubSocket.last.url).toBe(VOICE_SERVER_URL);
    expect(StubSocket.last.sent).toEqual([]);
    closeWith(1006);
    expect(await starting).toEqual({ on: false, reason: expected });
    expect(stored.get('atc.voicePassword')).toBe('correct horse');
    expect(replaced).toEqual([]);
  });
});

describe('failedLineRow', () => {
  const clip: Clip = { id: 1, line: { speaker: 'pilot', callsign: 'DAL4', text: 'Wilco.' }, voice: voiceNamed('Gary') };

  it('says a line that failed by itself, and nothing once the server is lost: that was said once', () => {
    expect(failedLineRow(clip, 'speak: HTTP 500', false)).toBe('DAL4: the line "Wilco." failed: speak: HTTP 500');
    expect(failedLineRow(clip, 'the voice server closed the connection', true)).toBeNull();
  });
});
