import { describe, expect, it } from 'vitest';
import { VOICES, voiceNamed } from './voices.ts';

describe('VOICES', () => {
  it("are Phase 0's six, three per provider, each name once", () => {
    expect(VOICES.map((v) => v.name).sort()).toEqual(['Daniel', 'Derrick', 'Gary', 'Rob', 'Russell', 'Sebastian']);
    expect(VOICES.filter((v) => v.provider === 'cartesia').map((v) => v.name)).toEqual(['Sebastian', 'Derrick', 'Gary']);
    expect(VOICES.filter((v) => v.provider === 'elevenlabs').map((v) => v.name)).toEqual(['Daniel', 'Rob', 'Russell']);
  });

  it("keep each speed inside its provider's range", () => {
    // ElevenLabs voice_settings.speed 0.7-1.2; Cartesia generation_config.speed 0.6-1.5.
    for (const v of VOICES) {
      const [lo, hi] = v.provider === 'elevenlabs' ? [0.7, 1.2] : [0.6, 1.5];
      expect(v.speed, v.name).toBeGreaterThanOrEqual(lo);
      expect(v.speed, v.name).toBeLessThanOrEqual(hi);
    }
  });

  it('are found by name, and an unknown name throws', () => {
    expect(voiceNamed('Gary').provider).toBe('cartesia');
    expect(() => voiceNamed('Bob')).toThrow('no voice "Bob"; the voices are Sebastian, Derrick, Gary, Daniel, Rob, Russell');
  });
});
