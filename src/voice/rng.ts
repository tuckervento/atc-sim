// Seeded choices for the radio's wording, ported from spikes/voice-loop/live/readback.ts: the
// same seed gives the same lines, so a session's radio is reproducible.

/** Returns [0, 1). */
export type Rng = () => number;

/** mulberry32: small, fast, seeded. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a: a stable hash of text, for choices fixed per flight. */
export function fnv(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0;
  return h;
}

export function pick<T>(rng: Rng, options: readonly T[]): T {
  const choice = options[Math.floor(rng() * options.length)];
  if (choice === undefined) throw new Error('pick() from an empty list');
  return choice;
}
