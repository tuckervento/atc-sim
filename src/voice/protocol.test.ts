import { describe, expect, it } from 'vitest';
import { CLOSE, closeReason, decodeAudio, encodeAudio, parseClientMessage, type ClientMessage } from './protocol.ts';

describe('audio frames', () => {
  it('round-trip kind, id and samples', () => {
    const pcm = new Uint8Array([1, 2, 3, 4, 250, 251]);
    for (const kind of ['mic', 'voice'] as const) {
      for (const id of [0, 1, 70_000, 0xffff_ffff]) {
        const frame = decodeAudio(encodeAudio({ kind, id, pcm }));
        expect(frame.kind).toBe(kind);
        expect(frame.id).toBe(id);
        expect([...frame.pcm]).toEqual([...pcm]);
      }
    }
  });

  it('reject a frame shorter than its header, an unknown kind, or half a sample', () => {
    expect(() => decodeAudio(new Uint8Array([1, 0, 0]))).toThrow('shorter than its 5-byte header');
    expect(() => decodeAudio(new Uint8Array([9, 0, 0, 0, 0, 1, 2]))).toThrow('unknown kind byte 9');
    expect(() => decodeAudio(new Uint8Array([1, 7, 0, 0, 0, 1, 2, 3]))).toThrow("audio frame 7: 3 bytes isn't whole 16-bit samples");
    expect(() => encodeAudio({ kind: 'voice', id: 3, pcm: new Uint8Array(5) })).toThrow("audio frame 3: 5 bytes isn't whole");
    expect(() => encodeAudio({ kind: 'mic', id: -1, pcm: new Uint8Array(2) })).toThrow('must be a u32');
  });
});

describe('parseClientMessage', () => {
  it('reads back every request the client sends', () => {
    const messages: ClientMessage[] = [
      { type: 'stt-start', id: 1, hints: ['Kilo Echo', 'Speedbird'] },
      { type: 'stt-end', id: 1 },
      { type: 'stt-cancel', id: 2 },
      { type: 'interpret', id: 3, prompt: 'P', context: 'C', transcript: 'T', schema: { type: 'object' } },
      { type: 'interpret', id: 4, prompt: 'P', context: 'C', transcript: 'T', schema: null },
      { type: 'speak', id: 5, voice: 'Derrick', text: 'Roger.' },
    ];
    for (const m of messages) expect(parseClientMessage(JSON.stringify(m))).toEqual(m);
  });

  it('says what is wrong with a malformed one', () => {
    expect(() => parseClientMessage('{nope')).toThrow("isn't JSON");
    expect(() => parseClientMessage('[1]')).toThrow('not an object');
    expect(() => parseClientMessage('{"type":"dance","id":1}')).toThrow('unknown message type "dance"');
    expect(() => parseClientMessage('{"type":"stt-end"}')).toThrow('stt-end: id must be a u32');
    expect(() => parseClientMessage('{"type":"stt-start","id":1,"hints":"Alpha"}')).toThrow('stt-start: hints must be a list of strings');
    expect(() => parseClientMessage('{"type":"speak","id":1,"voice":"Derrick"}')).toThrow('speak: text must be a string');
    expect(() => parseClientMessage('{"type":"interpret","id":1,"prompt":"P","context":"C","transcript":"T","schema":[]}')).toThrow('interpret: schema must be an object or null');
  });

  it('parses an auth message', () => {
    const m: ClientMessage = { type: 'auth', password: 'correct horse battery' };
    expect(parseClientMessage(JSON.stringify(m))).toEqual(m);
  });

  it("refuses an auth message whose password isn't a string, or is too long, without repeating it", () => {
    expect(() => parseClientMessage('{"type":"auth","password":12345}')).toThrow(/^auth: password must be a string$/);
    expect(() => parseClientMessage('{"type":"auth"}')).toThrow(/^auth: password must be a string$/);
    expect(parseClientMessage(JSON.stringify({ type: 'auth', password: 'x'.repeat(200) }))).toEqual({ type: 'auth', password: 'x'.repeat(200) });
    expect(() => parseClientMessage(JSON.stringify({ type: 'auth', password: 'x'.repeat(201) }))).toThrow(/^auth: password is over 200 characters$/);
  });
});

describe('close codes', () => {
  it('closeReason names each CLOSE code and returns null for 1006', () => {
    expect(Object.fromEntries(Object.values(CLOSE).map((code) => [code, closeReason(code)]))).toEqual({
      4401: 'wrong voice password',
      4402: 'voice is done for today (the daily budget is spent); playing typed',
      4408: "the voice server didn't get a password in time",
      4429: 'too many wrong passwords; try again in 10 minutes',
      4503: 'voice is full right now; playing typed',
    });
    expect(closeReason(1006)).toBeNull();
  });
});
