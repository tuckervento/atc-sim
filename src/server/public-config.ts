// Public mode's settings (hosted-voice PLAN, Task 6), from the environment: fly.toml's [env] and
// Fly's secrets. A missing or bad one stops the server at start, named, and never with its value.

import { MAX_PASSWORD_CHARS } from '../voice/protocol.ts';

const MIN_PASSWORD_CHARS = 12;

export interface PublicConfig {
  password: string;
  hostnames: string[];
  origins: string[];
  /** Holds spend.json and voice-logs/: the Fly volume. */
  dataDir: string;
  dailyBudgetUsd: number;
  maxSessions: number;
  port: number;
}

/** Throws naming the first missing or bad variable, never its value. */
export function parsePublicConfig(env: Readonly<Record<string, string | undefined>>): PublicConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (value === undefined || value.trim() === '') throw new Error(`${name} is missing or empty`);
    return value;
  };
  const list = (name: string, what: string, ok: (s: string) => boolean): string[] => {
    const items = required(name).split(',').map((s) => s.trim()).filter((s) => s !== '');
    if (items.length === 0) throw new Error(`${name} is missing or empty`);
    if (!items.every(ok)) throw new Error(`${name} must be a comma list of ${what}`);
    return items;
  };
  /** The default is for an unset variable only: one set to nothing, or to something that isn't a number, is a mistake. */
  const number = (name: string, unset: number, what: string, ok: (n: number) => boolean): number => {
    const value = env[name];
    if (value === undefined) return unset;
    const n = value.trim() === '' ? Number.NaN : Number(value);
    if (!Number.isFinite(n) || !ok(n)) throw new Error(`${name} must be ${what}`);
    return n;
  };
  const password = required('VOICE_PASSWORD');
  // The page trims what's typed, so this one would be wrong however it was typed.
  if (password !== password.trim()) throw new Error('VOICE_PASSWORD has spaces at its start or end');
  if (password.length < MIN_PASSWORD_CHARS || password.length > MAX_PASSWORD_CHARS) throw new Error(`VOICE_PASSWORD must be ${MIN_PASSWORD_CHARS} to ${MAX_PASSWORD_CHARS} characters`);
  return {
    password,
    // Both are compared with a browser's headers exactly, so each must be written as a browser writes it.
    hostnames: list('VOICE_HOSTNAMES', 'hostnames like example.com or 127.0.0.1:8080', (s) => URL.parse(`http://${s}`)?.host === s),
    origins: list('VOICE_ORIGINS', 'origins like https://example.com, with no path or trailing slash', (s) => URL.parse(s)?.origin === s),
    dataDir: required('VOICE_DATA_DIR'),
    dailyBudgetUsd: number('VOICE_DAILY_BUDGET_USD', 10, 'a positive number of dollars', (n) => n > 0),
    maxSessions: number('VOICE_MAX_SESSIONS', 3, 'a whole number, 1 or more', (n) => Number.isInteger(n) && n >= 1),
    port: number('PORT', 8080, 'a port number, 1 to 65535', (n) => Number.isInteger(n) && n >= 1 && n <= 65_535),
  };
}
