// The setup screen (Phase 3, 3A.4; PRD §4.1): before a session the player picks the runway
// configuration, the traffic level, the pilot error rate, hard mode's ground stops (3B.5) and the seed. `setupChoices` is the pure
// part (what's offered); `showSetup` is the DOM, a card in place of the page until Start.
// The configurations are grouped by the wind their landing runways suit, named on an 8-point compass (runway-configs 3.7):
// the heading is ATIS's own (`windHeadingOf`), so a configuration's group and its ATIS wind agree.

import type { Airport } from '../../airport/types.ts';
import { windHeadingOf } from './atis.ts';
import { DEFAULT_ERROR_RATE, ERROR_RATES, type ErrorRate, type Setup } from './params.ts';
import { levelRates, peakTrafficOf, TRAFFIC_LEVELS, type TrafficLevel } from './traffic.ts';

export interface LevelChoice {
  level: TrafficLevel;
  arrivalsPerHour: number;
  departuresPerHour: number;
}

export interface ConfigurationChoice {
  id: string;
  name: string;
  /** Each level's traffic in this configuration; null: its data has no peak, so no live traffic. */
  levels: LevelChoice[] | null;
}

export type CompassPoint = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface WindGroup {
  /** Where the wind blows from that suits these configurations' landing runways. */
  windFrom: CompassPoint;
  configurations: ConfigurationChoice[];
}

export interface SetupChoices {
  /** In the airport's data order. */
  configurations: ConfigurationChoice[];
  /** The same choices by wind: groups in the order each first appears in the data, data order within one. */
  windGroups: WindGroup[];
  errors: readonly ErrorRate[];
}

const COMPASS_POINTS: readonly CompassPoint[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** The compass point nearest `heading` (degrees, 0–359): each covers 45°, centred on it. */
export function compassPoint(heading: number): CompassPoint {
  const point = COMPASS_POINTS[Math.round((((heading % 360) + 360) % 360) / 45) % 8];
  if (point === undefined) throw new Error(`compassPoint: heading ${heading} is not a number of degrees`);
  return point;
}

export function setupChoices(airport: Airport): SetupChoices {
  const configurations = airport.configurations.map((c): ConfigurationChoice => {
    const peak = peakTrafficOf(airport, c.id);
    const levels =
      peak === null
        ? null
        : (Object.keys(TRAFFIC_LEVELS) as TrafficLevel[]).map((level) => {
            const rates = levelRates(peak, level);
            return { level, arrivalsPerHour: Object.values(rates.arrivalsPerHour).reduce((a, b) => a + b, 0), departuresPerHour: rates.departuresPerHour };
          });
    return { id: c.id, name: c.name, levels };
  });
  const windGroups: WindGroup[] = [];
  airport.configurations.forEach((c, i) => {
    const choice = configurations[i];
    if (choice === undefined) throw new Error(`setupChoices: no choice made for configuration '${c.id}'`);
    const windFrom = compassPoint(windHeadingOf(c));
    const group = windGroups.find((g) => g.windFrom === windFrom);
    if (group) group.configurations.push(choice);
    else windGroups.push({ windFrom, configurations: [choice] });
  });
  return { configurations, windGroups, errors: ERROR_RATES };
}

const WIND_NAMES: Record<CompassPoint, string> = {
  N: 'north',
  NE: 'north-east',
  E: 'east',
  SE: 'south-east',
  S: 'south',
  SW: 'south-west',
  W: 'west',
  NW: 'north-west',
};

/** "20.5" or "20": an hourly number as the screen shows it. */
function perHour(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

const ERROR_NOTES: Record<ErrorRate, string> = { off: 'none, and no ATIS', low: 'one or two an hour', medium: 'about four an hour', high: 'about eight an hour' };

export interface SetupResult {
  setup: Setup;
  /** What was typed in the voice field, untrimmed; '' when the field isn't offered or is empty. */
  voicePassword: string;
}

/**
 * Shows the setup card in `container` (replacing what's there), starting from `initial`, and
 * resolves with the player's choice when they press Start. `voiceField`, when not null, adds the
 * voice password field (the production build with a voice server, hosted-voice PLAN Task 7),
 * starting from `initial`.
 */
export function showSetup(container: HTMLElement, airport: Airport, initial: Setup, voiceField: { initial: string } | null): Promise<SetupResult> {
  const choices = setupChoices(airport);
  let chosen: Setup = { ...initial };

  const page = el('main', 'setup');
  const card = el('form', 'setup-card');
  card.append(el('h1', '', `${airport.id} · ${airport.name}`), el('p', 'dim', 'Ground. Pick the session, then Start.'));

  const configSection = section('Runway configuration');
  const levelSection = section('Traffic');
  const errorSection = section('Pilot mistakes');
  errorSection.append(el('p', 'dim', 'A pilot hears a taxi wrong, reads it back wrong, and does it unless you correct them. With mistakes, departures report the ATIS letter, sometimes an old one.'));

  for (const group of choices.windGroups) {
    configSection.append(el('p', 'wind-group', `Wind from the ${WIND_NAMES[group.windFrom]}`));
    for (const c of group.configurations) {
      configSection.append(radio('config', c.id, `${c.name}${c.levels === null ? ' — no traffic in its data' : ''}`, c.id === chosen.config, () => {
        chosen = { ...chosen, config: c.id };
        drawLevels();
      }));
    }
  }

  const levelList = el('div', '');
  levelSection.append(levelList);
  function drawLevels(): void {
    const levels = choices.configurations.find((c) => c.id === chosen.config)?.levels ?? null;
    levelList.replaceChildren();
    if (levels === null) {
      levelList.append(el('p', 'dim', 'No live traffic: the map only.'));
      return;
    }
    for (const l of levels) {
      levelList.append(radio('level', l.level, `${l.level}: ${perHour(l.arrivalsPerHour)} arrivals, ${perHour(l.departuresPerHour)} departures an hour`, l.level === chosen.level, () => {
        chosen = { ...chosen, level: l.level };
      }));
    }
  }
  drawLevels();

  for (const rate of choices.errors) {
    errorSection.append(radio('errors', rate, `${rate}: ${ERROR_NOTES[rate]}${rate === DEFAULT_ERROR_RATE ? ' (default)' : ''}`, rate === chosen.errors, () => {
      chosen = { ...chosen, errors: rate };
    }));
  }

  const hardSection = section('Hard mode');
  hardSection.append(
    checkbox('groundstops', 'Ground stops: about once an hour, nothing leaves for one city for 8 to 15 minutes', chosen.groundStops, (on) => {
      chosen = { ...chosen, groundStops: on };
    }),
  );

  const seedSection = section('Seed');
  const seed = el('input', 'seed');
  seed.type = 'number';
  seed.min = '0';
  seed.step = '1';
  seed.value = String(chosen.seed);
  seedSection.append(seed, el('span', 'dim', ' the same seed gives the same traffic'));

  const start = el('button', 'start', 'Start');
  start.type = 'submit';
  const assistSection = section('Assists');
  assistSection.append(
    checkbox('handoffs', "Automatic handoffs: one at its runway's departure line goes to tower, one at its ramp entrance to ramp, with nothing said", chosen.autoHandoffs, (on) => {
      chosen = { ...chosen, autoHandoffs: on };
    }),
  );

  const voiceSection = section('Voice');
  const voicePassword = el('input', 'voice-password');
  voicePassword.type = 'password';
  voicePassword.autocomplete = 'off';
  voicePassword.name = 'voice-password';
  voicePassword.value = voiceField?.initial ?? '';
  const voiceLabel = el('label', '');
  voiceLabel.append(document.createTextNode('Voice password '), voicePassword);
  voiceSection.append(voiceLabel, el('p', 'dim', 'Leave empty to play typed. Voice transcripts are kept to tune recognition.'));

  card.append(configSection, levelSection, errorSection, hardSection, assistSection, seedSection, ...(voiceField === null ? [] : [voiceSection]), start);
  page.append(card);
  container.replaceChildren(page);
  // Focused for Enter, but not scrolled to: the card is taller than a laptop screen, and its top is the configurations (3.7).
  start.focus({ preventScroll: true });

  return new Promise((resolve) => {
    card.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const n = Number(seed.value);
      if (!Number.isInteger(n) || n < 0 || n > 2 ** 32 - 1) {
        seed.setCustomValidity('A whole number from 0 to 4294967295');
        seed.reportValidity();
        return;
      }
      resolve({ setup: { ...chosen, seed: n }, voicePassword: voiceField === null ? '' : voicePassword.value });
    });
    seed.addEventListener('input', () => seed.setCustomValidity(''));
  });

  function section(title: string): HTMLFieldSetElement {
    const fs = el('fieldset', '');
    fs.append(el('legend', '', title));
    return fs;
  }
}

function radio(name: string, value: string, text: string, checked: boolean, onPick: () => void): HTMLLabelElement {
  const label = el('label', 'choice');
  const input = el('input', '');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.addEventListener('change', () => {
    if (input.checked) onPick();
  });
  label.append(input, document.createTextNode(` ${text}`));
  return label;
}

function checkbox(name: string, text: string, checked: boolean, onChange: (on: boolean) => void): HTMLLabelElement {
  const label = el('label', 'choice');
  const input = el('input', '');
  input.type = 'checkbox';
  input.name = name;
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  label.append(input, document.createTextNode(` ${text}`));
  return label;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
