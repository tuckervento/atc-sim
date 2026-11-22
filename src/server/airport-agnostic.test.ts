// Airports are data (Phase 1's rule, PRD Goal 5): the radio's code and the voice server's name
// no airport. Their tests may load KJFK; the code they test may not mention it, or any other
// airport the plan names.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const DIRS = ['src/voice', 'src/server'];
/** The airports in the data and the plan, by id and by name. */
const AIRPORTS = /\b(KJFK|JFK|KLGA|LGA|KPIT|PIT)\b|Kennedy|LaGuardia|Pittsburgh/i;

describe('the radio and the voice server', () => {
  it('name no airport in their code', () => {
    const hits: string[] = [];
    for (const dir of DIRS) {
      for (const file of readdirSync(join(ROOT, dir))) {
        if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
        readFileSync(join(ROOT, dir, file), 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (AIRPORTS.test(line)) hits.push(`${dir}/${file}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
