// The bench's sliders (radio-fx PLAN, R.2): one per numeric setting of the radio chain, with
// ranges inside what Web Audio accepts (DynamicsCompressorNode: threshold −100–0 dB, knee 0–40,
// ratio 1–20, attack and release 0–1 s), plus three per voice for its trim.

import type { RadioFxSettings, VoiceTrim } from '../game/radio-fx.ts';

export type NumericSetting = { [K in keyof RadioFxSettings]: RadioFxSettings[K] extends number ? K : never }[keyof RadioFxSettings];

export interface Slider<K extends string> {
  key: K;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

export const SLIDERS: readonly Slider<NumericSetting>[] = [
  { key: 'highPassHz', label: 'High-pass', min: 100, max: 800, step: 10, unit: 'Hz' },
  { key: 'lowPassHz', label: 'Low-pass', min: 1500, max: 6000, step: 50, unit: 'Hz' },
  { key: 'presenceHz', label: 'Presence centre', min: 500, max: 4000, step: 50, unit: 'Hz' },
  { key: 'presenceDb', label: 'Presence boost', min: -12, max: 12, step: 0.5, unit: 'dB' },
  { key: 'presenceQ', label: 'Presence width (Q)', min: 0.3, max: 5, step: 0.1, unit: '' },
  { key: 'compThresholdDb', label: 'Compressor threshold', min: -60, max: 0, step: 1, unit: 'dB' },
  { key: 'compKneeDb', label: 'Compressor knee', min: 0, max: 40, step: 1, unit: 'dB' },
  { key: 'compRatio', label: 'Compressor ratio', min: 1, max: 20, step: 0.5, unit: ':1' },
  { key: 'compAttackS', label: 'Compressor attack', min: 0, max: 0.1, step: 0.001, unit: 's' },
  { key: 'compReleaseS', label: 'Compressor release', min: 0.01, max: 1, step: 0.01, unit: 's' },
  { key: 'makeupDb', label: 'Makeup gain', min: 0, max: 30, step: 0.5, unit: 'dB' },
  { key: 'drive', label: 'Drive (past ±1 hard-clips)', min: 0, max: 10, step: 0.1, unit: '' },
  { key: 'noiseDb', label: 'Hiss while keyed', min: -80, max: -10, step: 1, unit: 'dBFS' },
  { key: 'clickDb', label: 'Key click', min: -60, max: 0, step: 1, unit: 'dB' },
  { key: 'tailMs', label: 'Squelch tail length', min: 0, max: 400, step: 5, unit: 'ms' },
  { key: 'tailDb', label: 'Squelch tail level', min: -60, max: 0, step: 1, unit: 'dB' },
  { key: 'outputDb', label: 'Output', min: -24, max: 6, step: 0.5, unit: 'dB' },
];

export const TRIM_SLIDERS: readonly Slider<keyof VoiceTrim>[] = [
  { key: 'gainDb', label: 'Gain', min: -12, max: 12, step: 0.5, unit: 'dB' },
  { key: 'eqHz', label: 'EQ centre', min: 300, max: 4000, step: 50, unit: 'Hz' },
  { key: 'eqDb', label: 'EQ boost', min: -12, max: 12, step: 0.5, unit: 'dB' },
];

/** The trim a voice without one starts from: unity, EQ centred mid-band. */
export const UNITY_TRIM: VoiceTrim = { gainDb: 0, eqHz: 1500, eqDb: 0 };

/** `settings` with `voice`'s trim set, or dropped when it's back to 0 dB gain and 0 dB EQ. */
export function withTrim(settings: RadioFxSettings, voice: string, trim: VoiceTrim): RadioFxSettings {
  const trims = { ...settings.trims };
  if (trim.gainDb === 0 && trim.eqDb === 0) delete trims[voice];
  else trims[voice] = { ...trim };
  return { ...settings, trims };
}
