import { describe, expect, it } from 'vitest';
import { parsePublicConfig } from './public-config.ts';

const PASSWORD = 'correct-horse-battery';
/** What fly.toml and the secrets set. */
const ENV = { VOICE_PASSWORD: PASSWORD, VOICE_HOSTNAMES: 'voice.fly.dev', VOICE_ORIGINS: 'https://tuckervento.github.io', VOICE_DATA_DIR: '/data' };

describe('parsePublicConfig', () => {
  it('throws naming each missing required variable', () => {
    for (const name of Object.keys(ENV)) {
      expect(() => parsePublicConfig({ ...ENV, [name]: undefined }), name).toThrow(`${name} is missing or empty`);
      expect(() => parsePublicConfig({ ...ENV, [name]: ' ' }), name).toThrow(`${name} is missing or empty`);
    }
  });

  it('refuses a password under 12 characters', () => {
    expect(() => parsePublicConfig({ ...ENV, VOICE_PASSWORD: 'x'.repeat(11) })).toThrow('VOICE_PASSWORD must be 12 to 200 characters');
    expect(parsePublicConfig({ ...ENV, VOICE_PASSWORD: 'x'.repeat(12) }).password).toBe('x'.repeat(12));
  });

  it('refuses a password the page could never send: spaces at an end, which it trims, or over 200 characters', () => {
    for (const password of [` ${PASSWORD}`, `${PASSWORD}\n`]) expect(() => parsePublicConfig({ ...ENV, VOICE_PASSWORD: password })).toThrow('VOICE_PASSWORD has spaces at its start or end');
    expect(() => parsePublicConfig({ ...ENV, VOICE_PASSWORD: 'x'.repeat(201) })).toThrow('VOICE_PASSWORD must be 12 to 200 characters');
    // Inside is fine: the page sends those.
    expect(parsePublicConfig({ ...ENV, VOICE_PASSWORD: 'correct horse battery' }).password).toBe('correct horse battery');
  });

  it('applies the defaults', () => {
    expect(parsePublicConfig(ENV)).toEqual({ password: PASSWORD, hostnames: ['voice.fly.dev'], origins: ['https://tuckervento.github.io'], dataDir: '/data', dailyBudgetUsd: 10, maxSessions: 3, port: 8080 });
    const set = parsePublicConfig({ ...ENV, VOICE_HOSTNAMES: 'a.example, 127.0.0.1:8080', VOICE_DAILY_BUDGET_USD: '0.25', VOICE_MAX_SESSIONS: '1', PORT: '9000' });
    expect(set).toMatchObject({ hostnames: ['a.example', '127.0.0.1:8080'], dailyBudgetUsd: 0.25, maxSessions: 1, port: 9000 });
  });

  it('refuses a non-numeric budget', () => {
    for (const bad of ['ten', '$10', '0', '-1', 'Infinity', '', '1e999']) expect(() => parsePublicConfig({ ...ENV, VOICE_DAILY_BUDGET_USD: bad }), bad).toThrow('VOICE_DAILY_BUDGET_USD must be a positive number of dollars');
    for (const bad of ['0', '2.5', 'three', '']) expect(() => parsePublicConfig({ ...ENV, VOICE_MAX_SESSIONS: bad }), bad).toThrow('VOICE_MAX_SESSIONS must be a whole number, 1 or more');
    for (const bad of ['0', '70000', 'http', '']) expect(() => parsePublicConfig({ ...ENV, PORT: bad }), bad).toThrow('PORT must be a port number, 1 to 65535');
  });

  it('refuses an origin or a hostname a browser would never send, which would turn everyone away', () => {
    for (const bad of ['https://tuckervento.github.io/', 'https://tuckervento.github.io/atc-sim', 'tuckervento.github.io', 'https://Tuckervento.github.io', 'https://a.example,nope']) {
      expect(() => parsePublicConfig({ ...ENV, VOICE_ORIGINS: bad }), bad).toThrow('VOICE_ORIGINS must be a comma list of origins like https://example.com, with no path or trailing slash');
    }
    for (const bad of ['https://voice.fly.dev', 'voice.fly.dev/ws', 'wss://voice.fly.dev/ws', 'Voice.fly.dev', 'a b']) {
      expect(() => parsePublicConfig({ ...ENV, VOICE_HOSTNAMES: bad }), bad).toThrow('VOICE_HOSTNAMES must be a comma list of hostnames like example.com or 127.0.0.1:8080');
    }
    for (const only of [',', ' , ']) expect(() => parsePublicConfig({ ...ENV, VOICE_ORIGINS: only })).toThrow('VOICE_ORIGINS is missing or empty');
    expect(parsePublicConfig({ ...ENV, VOICE_ORIGINS: 'http://localhost:4173,https://a.example' }).origins).toEqual(['http://localhost:4173', 'https://a.example']);
  });

  it('no error message contains the password value', () => {
    const messages: string[] = [];
    const attempt = (env: Record<string, string | undefined>) => {
      try {
        parsePublicConfig(env);
      } catch (e) {
        messages.push(String(e));
      }
    };
    for (const password of [PASSWORD, ` ${PASSWORD}`, PASSWORD.repeat(20), PASSWORD.slice(0, 7)]) {
      attempt({ ...ENV, VOICE_PASSWORD: password, VOICE_DATA_DIR: undefined });
      // Pasted into the wrong setting.
      for (const name of ['VOICE_HOSTNAMES', 'VOICE_ORIGINS', 'VOICE_DAILY_BUDGET_USD', 'VOICE_MAX_SESSIONS', 'PORT']) attempt({ ...ENV, [name]: `${password} ${password}` });
    }
    expect(messages).toHaveLength(24);
    for (const m of messages) expect(m).not.toContain(PASSWORD.slice(0, 7));
  });
});
