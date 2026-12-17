// The map sheet's page: one self-contained, zoomable HTML file drawing a loaded airport, for
// answering data questions. `npm run render-airport` writes it plain; `npm run audit-routes` adds
// numbered marks. map-client.js draws it, map.css styles it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { edgePolyline, indexAirport } from '../../src/airport/graph.ts';
import { loadAirport } from '../../src/airport/load.ts';
import type { Airport, EdgeId, NodeId } from '../../src/airport/types.ts';
import { validateAirport, type ValidationResult } from '../../src/airport/validate.ts';
import { convertOverpass, type OsmContext } from './convert.ts';
import { importOptions } from './import-options.ts';

const ROOT = new URL('../../', import.meta.url);

/** A numbered badge at a node, the edges to draw with it, and its entry in the side panel. */
export interface SheetMark {
  number: number;
  node: NodeId;
  edges: EdgeId[];
  title: string;
  /** Under the title, one line each. */
  lines: string[];
}

export interface AirportFiles {
  airport: Airport;
  /** The parsed overrides file, if there is one. */
  overrides: unknown;
  /** Paths from the repo root, base first. */
  files: string[];
}

/**
 * data/airports/<id>.json plus <id>.overrides.json, merged. null: there's no such airport file.
 * @throws AirportLoadError if they don't load.
 */
export function readAirport(id: string): AirportFiles | null {
  const baseUrl = new URL(`data/airports/${id}.json`, ROOT);
  const overridesUrl = new URL(`data/airports/${id}.overrides.json`, ROOT);
  if (!existsSync(baseUrl)) return null;
  const base = JSON.parse(readFileSync(baseUrl, 'utf8')) as unknown;
  const overrides = existsSync(overridesUrl) ? (JSON.parse(readFileSync(overridesUrl, 'utf8')) as unknown) : undefined;
  return {
    airport: loadAirport(base, overrides),
    overrides,
    files: [`data/airports/${id}.json`, ...(overrides === undefined ? [] : [`data/airports/${id}.overrides.json`])],
  };
}

export interface WrittenSheet {
  path: string;
  bytes: number;
  validation: ValidationResult;
  /** Whether OSM context from data/airports/raw was overlaid. */
  context: boolean;
}

/** Writes dist/maps/<name>.html for `source`, with `marks` if given. */
export function writeSheet(id: string, name: string, source: AirportFiles, marks?: SheetMark[]): WrittenSheet {
  const { airport, overrides, files } = source;
  const rawUrl = new URL(`data/airports/raw/${id}.overpass.json`, ROOT);
  const validation = validateAirport(airport);
  const index = indexAirport(airport);
  // Every edge's full polyline, so the page doesn't need the graph code.
  const lines: Record<string, [number, number][]> = {};
  for (const edge of airport.edges) {
    if (index.nodes.has(edge.from) && index.nodes.has(edge.to)) lines[edge.id] = edgePolyline(index, edge);
  }
  let context: OsmContext | null = null;
  // Same options as the import (check-in points, terminal buildings), so the overlay's "stands
  // that are not gates" match the base file.
  if (existsSync(rawUrl)) context = convertOverpass(id, JSON.parse(readFileSync(rawUrl, 'utf8')) as unknown, importOptions(overrides, `data/airports/${id}.overrides.json`)).context;

  const data = {
    airport,
    lines,
    issues: [...validation.errors, ...validation.warnings],
    context,
    files,
    renderedFrom: context ? `data/airports/raw/${id}.overpass.json` : null,
    ...(marks === undefined ? {} : { marks }),
  };
  const client = readFileSync(new URL('map-client.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('map.css', import.meta.url), 'utf8');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(airport.id)} map sheet</title>
<style>${css}</style>
</head>
<body>
<div id="map"><svg id="svg" xmlns="http://www.w3.org/2000/svg"><g id="world"></g></svg></div>
<aside id="panel"></aside>
<div id="hover"></div>
<script type="application/json" id="data">${json}</script>
<script>${client}</script>
</body>
</html>
`;
  const outDir = new URL('dist/maps/', ROOT);
  mkdirSync(outDir, { recursive: true });
  const outUrl = new URL(`${name}.html`, outDir);
  writeFileSync(outUrl, html);
  return { path: fileURLToPath(outUrl), bytes: Buffer.byteLength(html), validation, context: context !== null };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}
