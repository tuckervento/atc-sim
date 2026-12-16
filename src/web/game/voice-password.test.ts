import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearPassword, loadPassword, savePassword } from './voice-password.ts';

/** A localStorage in memory: the tests run under node, which has none. */
function memoryStorage(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the stored voice password', () => {
  it('trims the password it saves', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    savePassword('  correct horse \n');
    expect(storage.map.get('atc.voicePassword')).toBe('correct horse');
    expect(loadPassword()).toBe('correct horse');
  });

  it('survives a localStorage that throws', () => {
    const boom = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
    expect(loadPassword()).toBeNull();
    expect(() => savePassword('x')).not.toThrow();
    expect(() => savePassword('')).not.toThrow();
    expect(() => clearPassword()).not.toThrow();
  });

  it('clears, and an empty or spaces-only save clears too', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    savePassword('a');
    clearPassword();
    expect(loadPassword()).toBeNull();
    savePassword('a');
    savePassword('   ');
    expect(loadPassword()).toBeNull();
  });
});
