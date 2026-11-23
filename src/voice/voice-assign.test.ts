import { describe, expect, it } from 'vitest';
import { seededRng } from './rng.ts';
import { PILOT_VOICES, VoiceAssigner } from './voice-assign.ts';

/** 300 flights arriving one by one, each with up to 4 earlier flights nearby, all seeded. */
function session(seed: number) {
  const assigner = new VoiceAssigner(seededRng(seed));
  const world = seededRng(seed + 1000);
  const flights: string[] = [];
  const nearbyOf = new Map<string, string[]>();
  for (let i = 0; i < 300; i++) {
    const cs = `TST${i + 1}`;
    const count = Math.floor(world() * 5);
    const nearby = Array.from({ length: Math.min(count, flights.length) }, () => flights[Math.floor(world() * flights.length)] as string);
    nearbyOf.set(cs, nearby);
    assigner.voiceFor(cs, nearby);
    flights.push(cs);
  }
  return { assigner, flights, nearbyOf };
}

describe('VoiceAssigner', () => {
  it('puts 60-73% of 300 flights on Cartesia', () => {
    const { assigner, flights, nearbyOf } = session(1);
    const cartesia = flights.filter((cs) => assigner.voiceFor(cs, nearbyOf.get(cs) ?? []).provider === 'cartesia').length;
    console.log(`Cartesia: ${cartesia} of 300 (${((cartesia / 300) * 100).toFixed(1)}%)`);
    expect(cartesia / 300).toBeGreaterThanOrEqual(0.6);
    expect(cartesia / 300).toBeLessThanOrEqual(0.73);
  });

  it("never changes a flight's voice", () => {
    const { assigner, flights } = session(2);
    const first = new Map(flights.map((cs) => [cs, assigner.voiceFor(cs, [])]));
    const shuffle = seededRng(7);
    for (const cs of flights) {
      const others = Array.from({ length: 5 }, () => flights[Math.floor(shuffle() * flights.length)] as string);
      expect(assigner.voiceFor(cs, others), cs).toBe(first.get(cs));
    }
    expect(PILOT_VOICES.map((v) => v.name)).toEqual(['Sebastian', 'Derrick', 'Gary', 'Daniel', 'Rob', 'Russell']);
  });

  it('gives a new flight a voice no nearby flight has, while one is free in either provider', () => {
    const { assigner, flights, nearbyOf } = session(3);
    for (const cs of flights) {
      const near = (nearbyOf.get(cs) ?? []).filter((n) => n !== cs);
      const taken = new Set(near.map((n) => assigner.voiceFor(n, [])));
      if (taken.size < PILOT_VOICES.length) expect(taken.has(assigner.voiceFor(cs, [])), cs).toBe(false);
    }
    // Five flights nearby holding five distinct voices: the sixth gets the one voice left, whichever provider it drew.
    for (let seed = 0; seed < 20; seed++) {
      const a = new VoiceAssigner(seededRng(seed));
      const held = new Map<string, string>();
      for (let i = 0; held.size < PILOT_VOICES.length - 1 && i < 500; i++) {
        const v = a.voiceFor(`X${i}`, [...held.keys()]);
        if (![...held.values()].includes(v.name)) held.set(`X${i}`, v.name);
      }
      expect(held.size, `seed ${seed}`).toBe(PILOT_VOICES.length - 1);
      const left = PILOT_VOICES.map((v) => v.name).filter((n) => !held.has(n) && ![...held.values()].includes(n));
      expect(left, `seed ${seed}`).toHaveLength(1);
      expect(a.voiceFor('NEW1', [...held.keys()]).name, `seed ${seed}`).toBe(left[0]);
    }
  });

  it('can give Daniel to a pilot, now that tower no longer has him', () => {
    const { assigner, flights } = session(4);
    expect(PILOT_VOICES.map((v) => v.name)).toContain('Daniel');
    expect(flights.filter((cs) => assigner.voiceFor(cs, []).name === 'Daniel').length).toBeGreaterThan(0);
  });
});
