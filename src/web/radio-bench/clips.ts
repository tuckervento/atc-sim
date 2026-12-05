// Which recorded clips the bench plays (radio-fx PLAN, R.2): for each in-game voice (voices.ts),
// lines 05, 06, 24 and 31 of spikes/voice-loop/test-set/script.md, at the voice's in-game speed.
// The clips are tts-bench.ts's: samples/<provider>/<voice>/<line>-x<speed>.wav, where the voice
// folder is the lower-cased name (Rob's and Russell's were copied in under theirs, R.2).
// Variants (`-no-accent-field`, `-model-…`), calibration clips (`speed/`) and other speeds are
// left out, so every voice is heard as the game plays it.

import { VOICES, type VoiceSpec } from '../../voice/voices.ts';

/** The lines every voice read in Phase 0's bake-off (tts-bench.ts's SAMPLE_LINES). */
export const BENCH_LINES = ['05', '06', '24', '31'] as const;

export interface BenchClip {
  voice: VoiceSpec;
  line: string;
  /** As given, for fetching. */
  path: string;
}

const expectedPath = (v: VoiceSpec, line: string) => `${v.provider}/${v.name.toLowerCase()}/${line}-x${v.speed}.wav`;

/** The bench's clips among `paths`, in voice then line order, and the expected paths of those absent. */
export function benchClips(paths: readonly string[], voices: readonly VoiceSpec[] = VOICES): { clips: BenchClip[]; missing: string[] } {
  const found = new Map<string, string>(); // expected path → given path
  for (const path of paths) {
    const parts = path.split('/');
    if (parts.length < 3) continue;
    const key = parts.slice(-3).join('/');
    for (const v of voices) {
      for (const line of BENCH_LINES) {
        if (key !== expectedPath(v, line)) continue;
        const already = found.get(key);
        if (already !== undefined) throw new Error(`radio bench: two clips for ${v.name} ${line}: ${already} and ${path}`);
        found.set(key, path);
      }
    }
  }
  const clips: BenchClip[] = [];
  const missing: string[] = [];
  for (const v of voices) {
    for (const line of BENCH_LINES) {
      const key = expectedPath(v, line);
      const path = found.get(key);
      if (path === undefined) missing.push(key);
      else clips.push({ voice: v, line, path });
    }
  }
  return { clips, missing };
}
