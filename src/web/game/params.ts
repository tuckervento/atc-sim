// The session's URL parameters beyond 1.7's `?airport=` (map/airports.ts). Pure.

export type SeedParamResult = { ok: true; seed: number } | { ok: false; message: string };

/** The sim's RNG keeps 32 bits of the seed (src/sim/rng.ts), so larger seeds would repeat smaller ones. */
const MAX_SEED = 2 ** 32 - 1;

/** `?seed=<whole number>` from a query string (`location.search`). Absent or empty: 1. */
export function parseSeedParam(search: string): SeedParamResult {
  const raw = new URLSearchParams(search).get('seed') ?? '';
  if (raw === '') return { ok: true, seed: 1 };
  const seed = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!(seed <= MAX_SEED)) return { ok: false, message: `Bad seed "${raw}": use a whole number from 0 to ${MAX_SEED}, e.g. ?seed=7.` };
  return { ok: true, seed };
}

/** Which interpreter reads spoken transmissions (2.10): terse output, the default (Q, 2026-11-22), or strict JSON. */
export type InterpMode = 'json' | 'terse';

export type InterpParamResult = { ok: true; interp: InterpMode } | { ok: false; message: string };

/** `?interp=terse|json` (dev only). Absent or empty: terse, which Q chose after playing both (2.10). */
export function parseInterpParam(search: string): InterpParamResult {
  const raw = new URLSearchParams(search).get('interp') ?? '';
  if (raw === '' || raw === 'terse') return { ok: true, interp: 'terse' };
  if (raw === 'json') return { ok: true, interp: 'json' };
  return { ok: false, message: `Bad interp "${raw}": use json or terse, e.g. ?interp=terse.` };
}

/** Whether the radio's lines play through the radio chain (radio-fx PLAN, R.4). */
export type RadioFxMode = 'on' | 'off';

export type RadioFxParamResult = { ok: true; radioFx: RadioFxMode } | { ok: false; message: string };

/** `?radiofx=on|off` (dev only). Absent or empty: on, which Q chose after playing both (R.5, 2026-12-05). */
export function parseRadioFxParam(search: string): RadioFxParamResult {
  const raw = new URLSearchParams(search).get('radiofx') ?? '';
  if (raw === '' || raw === 'on') return { ok: true, radioFx: 'on' };
  if (raw === 'off') return { ok: true, radioFx: 'off' };
  return { ok: false, message: `Bad radiofx "${raw}": use on or off, e.g. ?radiofx=on.` };
}
