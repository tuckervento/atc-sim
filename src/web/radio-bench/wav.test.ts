import { describe, expect, it } from 'vitest';
import { parseWav } from './wav.ts';

/** A WAV file's bytes: a RIFF header, an optional extra chunk, `fmt ` and `data`. */
function wav(o: { samples?: number[]; format?: number; channels?: number; bits?: number; rate?: number; extra?: boolean; riff?: string } = {}): Uint8Array {
  const samples = o.samples ?? [0, 0x4000, -0x8000, 0x7fff];
  const bits = o.bits ?? 16;
  const channels = o.channels ?? 1;
  const rate = o.rate ?? 24000;
  const data = samples.length * 2;
  const extra = o.extra ? 8 + 4 : 0;
  const buf = new DataView(new ArrayBuffer(12 + extra + 24 + 8 + data));
  const text = (at: number, s: string) => [...s].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
  text(0, o.riff ?? 'RIFF');
  buf.setUint32(4, buf.byteLength - 8, true);
  text(8, 'WAVE');
  let at = 12;
  if (o.extra) {
    text(at, 'LIST');
    buf.setUint32(at + 4, 4, true);
    text(at + 8, 'INFO');
    at += 12;
  }
  text(at, 'fmt ');
  buf.setUint32(at + 4, 16, true);
  buf.setUint16(at + 8, o.format ?? 1, true);
  buf.setUint16(at + 10, channels, true);
  buf.setUint32(at + 12, rate, true);
  buf.setUint32(at + 16, (rate * channels * bits) / 8, true);
  buf.setUint16(at + 20, (channels * bits) / 8, true);
  buf.setUint16(at + 22, bits, true);
  at += 24;
  text(at, 'data');
  buf.setUint32(at + 4, data, true);
  samples.forEach((s, i) => buf.setInt16(at + 8 + i * 2, s, true));
  return new Uint8Array(buf.buffer);
}

describe('parseWav', () => {
  it('reads mono 16-bit PCM as samples in [-1, 1) with its rate', () => {
    const w = parseWav(wav());
    expect(w.sampleRate).toBe(24000);
    expect([...w.samples]).toEqual([0, 0.5, -1, 0x7fff / 0x8000]);
  });

  it('skips chunks before fmt and data', () => {
    expect([...parseWav(wav({ extra: true, samples: [0x2000] })).samples]).toEqual([0.25]);
  });

  it.each([
    ['not RIFF', { riff: 'RIFX' }, /RIFF/],
    ['stereo', { channels: 2 }, /mono/],
    ['8-bit', { bits: 8 }, /16-bit/],
    ['not PCM', { format: 3 }, /PCM/],
  ])('refuses a file that is %s', (_name, opts, reason) => {
    expect(() => parseWav(wav(opts))).toThrow(reason);
  });
});
