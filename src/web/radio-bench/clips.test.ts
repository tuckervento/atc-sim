import { describe, expect, it } from 'vitest';
import { VOICES } from '../../voice/voices.ts';
import { BENCH_LINES, benchClips } from './clips.ts';

/** As import.meta.glob names them, from src/web/radio-bench/. */
const P = '../../../spikes/voice-loop/samples/';

/** Every clip the bench wants, at each voice's in-game speed. */
const all = VOICES.flatMap((v) => BENCH_LINES.map((n) => `${P}${v.provider}/${v.name.toLowerCase()}/${n}-x${v.speed}.wav`));

describe('benchClips', () => {
  it('maps the real file names to their voices, in voice then line order, with none missing', () => {
    const { clips, missing } = benchClips([...all].reverse());
    expect(missing).toEqual([]);
    expect(clips).toHaveLength(24);
    expect(clips.slice(0, 2).map((c) => [c.voice.name, c.line])).toEqual([
      ['Sebastian', '05'],
      ['Sebastian', '06'],
    ]);
    const find = (path: string) => clips.find((c) => c.path === P + path);
    expect(find('cartesia/gary/05-x1.25.wav')?.voice.name).toBe('Gary');
    expect(find('elevenlabs/daniel/31-x0.9.wav')?.line).toBe('31');
    expect(find('elevenlabs/rob/24-x1.wav')?.voice.name).toBe('Rob');
  });

  it('ignores variants, calibration clips, other speeds, other providers and other lines', () => {
    const noise = [
      'cartesia/sebastian/05-x1.25-no-accent-field.wav',
      'cartesia/derrick/24-x1-model-sonic-3.wav',
      'cartesia/derrick/24-x1.wav',
      'cartesia/derrick/speed/05-x1.25.wav',
      'elevenlabs/daniel/05-x1.wav',
      'openai/cedar/05-x1.wav',
      'cartesia/gary/02-x1.25.wav',
      'elevenlabs/rob/05-x1.wav.bak',
    ].map((p) => P + p);
    const { clips } = benchClips([...noise, ...all]);
    expect(clips.map((c) => c.path).sort()).toEqual([...all].sort());
  });

  it("names each missing clip by the path it's expected at", () => {
    const { clips, missing } = benchClips(all.filter((p) => !p.includes('/russell/') && !p.endsWith('gary/06-x1.25.wav')));
    expect(clips).toHaveLength(19);
    expect(missing).toEqual(['cartesia/gary/06-x1.25.wav', 'elevenlabs/russell/05-x1.wav', 'elevenlabs/russell/06-x1.wav', 'elevenlabs/russell/24-x1.wav', 'elevenlabs/russell/31-x1.wav']);
  });

  it('refuses two files for the same voice and line', () => {
    expect(() => benchClips([...all, `elsewhere/samples/cartesia/gary/05-x1.25.wav`])).toThrow(/Gary 05/);
  });
});
