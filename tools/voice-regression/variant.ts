// The interpreter variants the regression tool can measure, picked with --variant. One is the
// game's own (2.3): gpt-6-luna, the static prompt, strict JSON and readAnswer. Task 2.10 adds its
// variants here (terse output with the syntax checklist, read by parseTerse; a faster model), so
// a run measures exactly one variant and the rest of the tool doesn't change.

import type { Airport } from '../../src/airport/types.ts';
import { openaiInterpreter } from '../../src/server/openai.ts';
import type { Interpreter } from '../../src/server/services.ts';
import { readAnswer, readTerse, type Interpretation } from '../../src/voice/answer.ts';
import { staticPrompt, terseStaticPrompt } from '../../src/voice/prompt.ts';
import type { JsonSchema } from '../../src/voice/protocol.ts';
import { TRANSMISSION_SCHEMA } from '../../src/voice/schema.ts';

export interface InterpreterVariant {
  /** One line for the report. */
  description: string;
  /** The static, cached part of the prompt. */
  prompt(airport: Airport): string;
  /** Strict JSON in this shape, or null for free text. */
  schema: JsonSchema | null;
  /** The model's answer text as a command, or not understood. */
  read(text: string, onFrequency: ReadonlySet<string>, airport: Airport): Interpretation;
  /** The .env.local variable holding the provider's key. */
  keyVar: string;
  interpreter(key: string): Interpreter;
}

export const VARIANTS: Readonly<Record<string, InterpreterVariant>> = {
  json: {
    description: "the game's interpreter (2.3): gpt-6-luna, strict JSON, readAnswer",
    prompt: staticPrompt,
    schema: TRANSMISSION_SCHEMA,
    read: readAnswer,
    keyVar: 'OPENAI_API_KEY',
    interpreter: (key) => openaiInterpreter({ key }),
  },
  terse: {
    description: 'gpt-6-luna, terse output with the syntax checklist, read by parseTerse (2.10)',
    prompt: terseStaticPrompt,
    schema: null,
    read: readTerse, // with the airport: route names are checked (P.9)
    keyVar: 'OPENAI_API_KEY',
    interpreter: (key) => openaiInterpreter({ key }),
  },
};

export const DEFAULT_VARIANT = 'json';
