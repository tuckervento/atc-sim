import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readEnvFile, redact, requireKey } from './env.ts';

// Made-up keys, shaped like real ones.
const KEY = 'sk-test-0123456789abcdefWXYZ';
const OTHER = 'dg-9876543210zyxwvu';

describe('requireKey', () => {
  it('names the variable when a key is missing, empty or has whitespace, and never shows the value', () => {
    expect(() => requireKey({}, 'DEEPGRAM_API_KEY')).toThrow('DEEPGRAM_API_KEY is missing or empty in .env.local or the environment');
    expect(() => requireKey({ DEEPGRAM_API_KEY: '  ' }, 'DEEPGRAM_API_KEY')).toThrow('DEEPGRAM_API_KEY is missing or empty');
    const spaced = 'abc123 def456';
    let message = '';
    try {
      requireKey({ OPENAI_API_KEY: spaced }, 'OPENAI_API_KEY');
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toBe('OPENAI_API_KEY contains whitespace; re-paste it');
    expect(message).not.toContain('abc123');
    expect(requireKey({ OPENAI_API_KEY: KEY }, 'OPENAI_API_KEY')).toBe(KEY);
  });
});

describe('redact', () => {
  it('removes every key, and words that carry a masked piece of one', () => {
    expect(redact(`bad key ${KEY} rejected`, [KEY, OTHER])).toBe('bad key [redacted] rejected');
    // OpenAI echoes a masked key: its first characters and its last four.
    expect(redact('Incorrect API key provided: sk-tes***WXYZ. Check it.', [KEY])).toBe('Incorrect API key provided: [redacted] Check it.');
    expect(redact(`two: ${OTHER},${KEY}`, [KEY, OTHER])).toBe('two: [redacted],[redacted]');
  });

  it('shortens long text', () => {
    expect(redact('x'.repeat(50), [], 20)).toBe(`${'x'.repeat(17)}...`);
  });
});

describe('readEnvFile', () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true });
    dir = null;
  });

  it('reads name=value lines', () => {
    dir = mkdtempSync(join(tmpdir(), 'atc-env-'));
    const path = join(dir, '.env.local');
    writeFileSync(path, `# keys\nOPENAI_API_KEY=${KEY}\nDEEPGRAM_API_KEY="${OTHER}"\n`);
    expect(readEnvFile(path)).toEqual({ OPENAI_API_KEY: KEY, DEEPGRAM_API_KEY: OTHER });
  });

  it('says where it looked when the file is missing', () => {
    expect(() => readEnvFile('/nonexistent/.env.local')).toThrow('no /nonexistent/.env.local: put the API keys there (see docs/plans/phase2/PLAN.md, Context, "Keys")');
  });
});
