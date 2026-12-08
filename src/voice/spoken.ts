// How names and numbers are said on the radio. Ported from spikes/voice-loop/live/readback.ts,
// plus flight numbers in group form (Q, 2026-11-22) and display names. Every function returns
// words only: no line on the radio carries a digit, so the voices never have to guess how one
// is read.

import { pick, type Rng } from './rng.ts';

const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
const PHONETIC: Readonly<Record<string, string>> = {
  A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Foxtrot', G: 'Golf', H: 'Hotel',
  I: 'India', J: 'Juliet', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa',
  Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey',
  X: 'X-ray', Y: 'Yankee', Z: 'Zulu',
};
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Ground-stop destinations as said; an unknown code is spelled phonetically. */
const CITIES: Readonly<Record<string, string>> = {
  ATL: 'Atlanta', BOS: 'Boston', LAX: 'Los Angeles', MIA: 'Miami', SFO: 'San Francisco', SEA: 'Seattle',
  ORD: 'Chicago', DFW: 'Dallas', DCA: 'Washington', IAD: 'Dulles', MCO: 'Orlando', FLL: 'Fort Lauderdale',
  LAS: 'Las Vegas', DEN: 'Denver', PHX: 'Phoenix', CLT: 'Charlotte', LHR: 'Heathrow', CDG: 'Paris',
  FRA: 'Frankfurt', MAD: 'Madrid', DUB: 'Dublin', AMS: 'Amsterdam', DOH: 'Doha', ZRH: 'Zurich', DXB: 'Dubai',
  // The traffic's destinations (3B.1, web traffic.ts DESTINATIONS).
  MSP: 'Minneapolis', DTW: 'Detroit', SLC: 'Salt Lake', SJU: 'San Juan', TPA: 'Tampa', BUF: 'Buffalo', PDX: 'Portland',
  YYZ: 'Toronto', MEX: 'Mexico City', MUC: 'Munich', MAN: 'Manchester', SNN: 'Shannon', KEF: 'Keflavik', IST: 'Istanbul',
  WAW: 'Warsaw', LIS: 'Lisbon', CPH: 'Copenhagen', ARN: 'Stockholm', FCO: 'Rome', VIE: 'Vienna', HEL: 'Helsinki',
  AUH: 'Abu Dhabi', DEL: 'Delhi', SIN: 'Singapore', ICN: 'Seoul', PEK: 'Beijing', TPE: 'Taipei', HND: 'Haneda', HKG: 'Hong Kong',
};

/** Whether citySpoken says `code` as a city ("ATL", "Atlanta"), not spelled out. */
export function isKnownCity(code: string): boolean {
  return Object.hasOwn(CITIES, code);
}

function word(list: readonly string[], i: number): string {
  const w = list[i];
  if (w === undefined) throw new Error(`no word for ${i}`);
  return w;
}

/** "2992" → "two niner niner two". */
export function digitsSpoken(digits: string): string {
  return [...digits]
    .map((d) => {
      if (!/^\d$/.test(d)) throw new Error(`not a digit: '${d}' in '${digits}'`);
      return word(DIGITS, Number(d));
    })
    .join(' ');
}

/** 0-99 as words: 7 "seven", 15 "fifteen", 45 "forty-five". */
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error(`numberWords takes 0-99, got ${n}`);
  if (n < 20) return word(ONES, n);
  const tens = word(TENS, Math.floor(n / 10));
  return n % 10 === 0 ? tens : `${tens}-${word(ONES, n % 10)}`;
}

/** Whole minutes, 1-999: 120 "one hundred twenty". */
export function minutesWords(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error(`minutes must be 1-999, got ${n}`);
  if (n < 100) return numberWords(n);
  const rest = n % 100;
  return rest === 0 ? `${word(ONES, Math.floor(n / 100))} hundred` : `${word(ONES, Math.floor(n / 100))} hundred ${numberWords(rest)}`;
}

/** A taxiway, lane or exit name: "KE" → "Kilo Echo", "A10" → "Alpha one zero", "13" → "one three". */
export function nameSpoken(name: string): string {
  return [...name]
    .map((ch) => {
      if (/\d/.test(ch)) return word(DIGITS, Number(ch));
      const w = PHONETIC[ch];
      if (w === undefined) throw new Error(`can't speak '${ch}' in '${name}'`);
      return w;
    })
    .join(' ');
}

/** The phonetic word for one letter: "P" → "Papa" (an ATIS letter). */
export function letterSpoken(letter: string): string {
  const w = PHONETIC[letter];
  if (w === undefined) throw new Error(`not a letter A-Z: '${letter}'`);
  return w;
}

/** "31L" → "three one left", "4R" → "four right", "13" → "one three". */
export function runwaySpoken(runway: string): string {
  const m = /^([1-9]\d?)([LCR]?)$/.exec(runway);
  if (!m) throw new Error(`bad runway '${runway}'`);
  const side = { L: ' left', C: ' center', R: ' right', '': '' }[m[2] as 'L' | 'C' | 'R' | ''];
  return `${digitsSpoken(m[1] ?? '')}${side}`;
}

/** "119.1" → "one one niner point one". */
export function frequencySpoken(frequency: string): string {
  const [whole, frac] = frequency.split('.');
  if (!whole || !/^\d+$/.test(whole) || (frac !== undefined && !/^\d+$/.test(frac))) throw new Error(`bad frequency '${frequency}'`);
  return frac === undefined ? digitsSpoken(whole) : `${digitsSpoken(whole)} point ${digitsSpoken(frac)}`;
}

/** "14:52" → "one four five two" or "fourteen fifty-two", picked by `rng`. */
export function timeSpoken(time: string, rng: Rng): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) throw new Error(`bad time '${time}'`);
  const [hh, mm] = [Number(m[1]), Number(m[2])];
  const asWords = mm === 0 ? `${numberWords(hh)} hundred` : mm < 10 ? `${numberWords(hh)} oh ${numberWords(mm)}` : `${numberWords(hh)} ${numberWords(mm)}`;
  return pick(rng, [digitsSpoken(`${m[1]}${m[2]}`), asWords]);
}

/** A ground-stop destination code as said. */
export function citySpoken(code: string): string {
  return CITIES[code] ?? nameSpoken(code);
}

/**
 * A flight number in group form (Q, 2026-11-22): 4 "four", 142 "one forty-two", 105 "one oh
 * five", 1123 "eleven twenty-three", 1204 "twelve oh four", 1100 "eleven hundred", 1000 "one
 * thousand".
 */
export function flightNumberSpoken(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) throw new Error(`a flight number is 0-9999, got ${n}`);
  if (n < 100) return numberWords(n);
  const [hi, lo] = [Math.floor(n / 100), n % 100];
  const tail = lo < 10 ? `oh ${word(ONES, lo)}` : numberWords(lo);
  if (n < 1000) return lo === 0 ? `${word(ONES, hi)} hundred` : `${word(ONES, hi)} ${tail}`;
  if (lo === 0) return n % 1000 === 0 ? `${word(ONES, n / 1000)} thousand` : `${numberWords(hi)} hundred`;
  return `${numberWords(hi)} ${tail}`;
}

/** A display name with its digits as words: "Terminal 4" → "Terminal four"; 100 and up digit by digit. */
export function wordsInName(name: string): string {
  return name.replace(/\d+/g, (run) => (run.length <= 2 ? numberWords(Number(run)) : digitsSpoken(run)));
}
