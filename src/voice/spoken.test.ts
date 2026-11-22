import { describe, expect, it } from 'vitest';
import { digitsSpoken, flightNumberSpoken, frequencySpoken, nameSpoken, runwaySpoken, timeSpoken, wordsInName } from './spoken.ts';

describe('spoken forms', () => {
  it('say digits one by one, with niner', () => {
    expect(digitsSpoken('2992')).toBe('two niner niner two');
    expect(frequencySpoken('119.1')).toBe('one one niner point one');
    expect(frequencySpoken('121')).toBe('one two one');
  });

  it('spell taxiway names phonetically, digits one by one', () => {
    expect(nameSpoken('KE')).toBe('Kilo Echo');
    expect(nameSpoken('A10')).toBe('Alpha one zero');
    expect(nameSpoken('13')).toBe('one three');
    expect(() => nameSpoken('K-E')).toThrow("can't speak '-' in 'K-E'");
  });

  it('say runways as the tower does', () => {
    expect(runwaySpoken('31L')).toBe('three one left');
    expect(runwaySpoken('4R')).toBe('four right');
    expect(runwaySpoken('13C')).toBe('one three center');
    expect(runwaySpoken('27')).toBe('two seven');
    expect(() => runwaySpoken('04L')).toThrow("bad runway '04L'");
  });

  it('say a release time either way, from the seed', () => {
    const digits = () => 0;
    const words = () => 0.99;
    expect(timeSpoken('14:52', digits)).toBe('one four five two');
    expect(timeSpoken('14:52', words)).toBe('fourteen fifty-two');
    expect(timeSpoken('09:05', words)).toBe('nine oh five');
    expect(timeSpoken('15:00', words)).toBe('fifteen hundred');
  });

  it('say flight numbers in group form (Q, 2026-11-22)', () => {
    const cases: Array<[number, string]> = [
      [4, 'four'],
      [23, 'twenty-three'],
      [100, 'one hundred'],
      [105, 'one oh five'],
      [142, 'one forty-two'],
      [175, 'one seventy-five'],
      [202, 'two oh two'],
      [1000, 'one thousand'],
      [1100, 'eleven hundred'],
      [1123, 'eleven twenty-three'],
      [1204, 'twelve oh four'],
      [2005, 'twenty oh five'],
      [1010, 'ten ten'],
      [3560, 'thirty-five sixty'],
      [9999, 'ninety-nine ninety-nine'],
    ];
    for (const [n, said] of cases) expect(flightNumberSpoken(n), String(n)).toBe(said);
    expect(() => flightNumberSpoken(10_000)).toThrow('a flight number is 0-9999, got 10000');
  });

  it("turn a display name's digits into words", () => {
    expect(wordsInName('Terminal 4')).toBe('Terminal four');
    expect(wordsInName('Hangar 17')).toBe('Hangar seventeen');
    expect(wordsInName('Stand 104')).toBe('Stand one zero four');
    expect(wordsInName('South Hardstand')).toBe('South Hardstand');
  });
});
