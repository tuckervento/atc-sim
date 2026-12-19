// Draws a scene and its aircraft onto a 2D canvas. Thin on purpose: what to draw and where
// come from the pure modules (scene, labels, view); this only paints.

import type { Point, RunwayRole } from '../../airport/types.ts';
import type { MapAircraft } from './aircraft.ts';
import { BLOCK_DX, BLOCK_DY, BLOCK_LINE_PX, dataBlockLayout, type DataBlock } from './datablock.ts';
import type { LabelKind, LabelLayer, MeasureLabel, PlacedLabel } from './labels.ts';
import { aircraftBox, aircraftMarkerRadius, aircraftOutline, aircraftScale } from './outline.ts';
import type { Scene, ScenePlace, SceneRunway } from './scene.ts';
import { AIRCRAFT_FONT, ENTRANCE_CLOSED_COLOR, LABEL_FONT, MIN_WIDTH_PX, OCCUPIED_COLOR, PALETTE, roleColor, RUNWAY_USE_COLOR } from './style.ts';
import { worldToScreen, type Viewport } from './view.ts';

/** Box padding around label text, px. */
/** Where a drawn route can't be said (3A.2). */
const DRAFT_FAIL_COLOR = '#ff4d4d';
/** A draft's tail past the junction it's sent to (3D.4): faint, so the sent part reads as the route. */
const DRAFT_TAIL_ALPHA = 0.3;

const PAD_X = 4;
const PAD_Y = 2;

export function labelMeasurer(ctx: CanvasRenderingContext2D): MeasureLabel {
  const cache = new Map<string, { widthPx: number; heightPx: number }>();
  return (text, kind) => {
    const key = `${kind}\u0000${text}`;
    let size = cache.get(key);
    if (!size) {
      ctx.font = LABEL_FONT[kind];
      const m = ctx.measureText(text);
      const fontPx = Number(/(\d+)px/.exec(LABEL_FONT[kind])?.[1]);
      size = { widthPx: m.width + 2 * PAD_X, heightPx: fontPx + 2 * PAD_Y };
      cache.set(key, size);
    }
    return size;
  };
}

/** A committed arrival's way out, as drawn: sim.ts's CommittedExitView. */
export interface MapExit {
  lines: Point[][];
  junction: Point | null;
  stop: Point | null;
}

/** A selected aircraft's path ahead (sim.ts trackAhead), in its selection color. */
export interface MapPath {
  line: Point[];
  color: string;
}

/**
 * A route being drawn with the mouse (3A.2, game/route-draw.ts): a solid line in the aircraft's
 * selection color, a bar at each hold-short, a ring at each crossing, a red cross where it can't
 * be said. Drawn on past the junction it's sent to (3D.4), the rest is faded, with a bar where it
 * stops at its limit.
 */
export interface MapDraft {
  line: Point[];
  /** Past the junction it's sent to: drawn faded. Empty when all of it is sent. */
  tail: Point[];
  /** Where it stops at its clearance limit: a bar, as a hold-short. null for a destination. */
  stop: Point | null;
  color: string;
  holdShorts: Point[];
  crossings: Point[];
  failAt: Point | null;
}

/** A ramp entrance serving the selected arrival's terminal (sim.ts entrancesFor); `open`: it has a gate for it now. */
export interface MapEntrance {
  id: string;
  open: boolean;
}

export function drawMap(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  view: Viewport,
  aircraft: MapAircraft[],
  /** The scene's labels (createLabelLayer over scene.labels), kept across frames. */
  labels: LabelLayer,
  /** The selected aircraft, each with the color of its ring and frame (game/selection.ts). */
  selected: ReadonlyMap<string, string> = new Map(),
  /** Gates to highlight: those the selected arrival can be given (sim.ts gatesFor). */
  highlightGates: ReadonlySet<string> = new Set(),
  /** Committed arrivals' ways out (sim.ts committedExits): keeping them clear is the player's job. */
  exits: readonly MapExit[] = [],
  /** Each selected aircraft's path ahead (sim.ts trackAhead), dashed in its selection color. */
  paths: readonly MapPath[] = [],
  /** The taxiway segments with an aircraft on them (sim.ts occupiedSegments), one polyline per edge. */
  occupied: readonly Point[][] = [],
  /** The selected arrival's ramp entrances (P.7): filled where it has a gate, hollow and muted where not. */
  entrances: readonly MapEntrance[] = [],
  /** The route being drawn with the mouse (3A.2), or null. */
  draft: MapDraft | null = null,
): void {
  // First, for every line below: a resize resets them, and paused, its redraw is the one that stays.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = PALETTE.background;
  ctx.fillRect(0, 0, view.widthPx, view.heightPx);
  const px = (p: Point) => worldToScreen(view, p);

  // Display-only areas, under everything.
  for (const area of scene.areas) {
    path(ctx, area.outline.map(px), true);
    if (area.kind === 'apron') {
      ctx.fillStyle = PALETTE.apron;
      ctx.fill();
    } else {
      ctx.fillStyle = area.kind === 'terminalBuilding' ? PALETTE.terminal : PALETTE.building;
      ctx.fill();
      ctx.strokeStyle = area.kind === 'terminalBuilding' ? PALETTE.terminalEdge : PALETTE.buildingEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  for (const place of scene.places) drawPlace(ctx, place, view);

  // Pavement: ramp lanes, then taxiways, then runways on top.
  for (const kind of ['rampLane', 'taxiway'] as const) {
    for (const edge of scene.edges) {
      if (edge.kind !== kind) continue;
      path(ctx, edge.line.map(px), false);
      ctx.strokeStyle = kind === 'taxiway' ? PALETTE.taxiway : PALETTE.rampLane;
      ctx.lineWidth = Math.max(edge.widthM * view.scale, MIN_WIDTH_PX[kind]);
      ctx.stroke();
      if (edge.closed) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = PALETTE.closed;
        ctx.lineWidth = Math.max(2, ctx.lineWidth / 3);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  for (const runway of scene.runways) drawRunway(ctx, runway, view);

  if (view.scale >= 0.5) {
    ctx.fillStyle = PALETTE.gate;
    for (const gate of scene.gates) {
      const [x, y] = px(gate.at);
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  // The gates the selected arrival can be given: at any zoom, larger, in the arrival color.
  if (highlightGates.size > 0) {
    ctx.fillStyle = roleColor('arrival');
    ctx.strokeStyle = roleColor('arrival');
    ctx.lineWidth = 1.5;
    for (const gate of scene.gates) {
      if (!highlightGates.has(gate.id)) continue;
      const [x, y] = px(gate.at);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }
  // The selected arrival's ramp entrances (P.7): a diamond, filled in the arrival color where it
  // has a gate it could be given from there, hollow and muted where it has none.
  if (entrances.length > 0) {
    const open = new Map(entrances.map((e) => [e.id, e.open]));
    ctx.lineWidth = 2;
    for (const entrance of scene.entrances) {
      const isOpen = open.get(entrance.id);
      if (isOpen === undefined) continue;
      const [x, y] = px(entrance.at);
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x + 8, y);
      ctx.lineTo(x, y + 8);
      ctx.lineTo(x - 8, y);
      ctx.closePath();
      if (isOpen) {
        ctx.fillStyle = roleColor('arrival');
        ctx.fill();
      }
      ctx.strokeStyle = isOpen ? roleColor('arrival') : ENTRANCE_CLOSED_COLOR;
      ctx.stroke();
    }
  }

  // Every taxiway segment with an aircraft on it (Q, 2026-11-23): one muted color, under the
  // selected aircraft's paths and the exit cue, so it never competes with them.
  if (occupied.length > 0) {
    ctx.save();
    ctx.strokeStyle = OCCUPIED_COLOR;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 5;
    for (const line of occupied) {
      path(ctx, line.map(px), false);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Each selected aircraft's path ahead (Q, 2026-11-23), dashed like the exit cue below, in its
  // selection color; thinner than the cue.
  if (paths.length > 0) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    for (const { line, color } of paths) {
      ctx.strokeStyle = color;
      path(ctx, line.map(px), false);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Each committed arrival's way out (Q, 2026-11-21): from tower's commit, about 20 s before
  // touchdown, until it has left it. Dashed in the arrival color at any zoom, a dot where it meets
  // the next junction, a ring where tower will stop the arrival's nose.
  if (exits.length > 0) {
    ctx.save();
    ctx.strokeStyle = roleColor('arrival');
    ctx.fillStyle = roleColor('arrival');
    ctx.globalAlpha = 0.85;
    for (const exit of exits) {
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      for (const line of exit.lines) {
        path(ctx, line.map(px), false);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (exit.junction) {
        const [x, y] = px(exit.junction);
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, 2 * Math.PI);
        ctx.fill();
      }
      if (exit.stop) {
        const [x, y] = px(exit.stop);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (draft) drawDraft(ctx, view, draft);

  // The map's labels are laid out against the map alone, once per view (labels.ts); an aircraft
  // or its data block only hides the ones it covers, so the rest never move.
  const blocks = aircraftBlocks(ctx, aircraft, view);
  const covers = [...aircraft.map((ac) => aircraftBox(ac, view)), ...blocks.map((b) => b.box)];
  const activeEnds = activeEndRoles(scene);
  for (const label of labels.visible(view, covers)) drawLabel(ctx, label, activeEnds.get(label.text));

  aircraft.forEach((ac, i) => {
    const block = blocks[i];
    const selectionColor = selected.get(ac.callsign);
    if (selectionColor !== undefined) drawSelection(ctx, ac, view, block, selectionColor);
    drawAircraft(ctx, ac, view);
    if (block) drawDataBlock(ctx, ac, block);
  });
}

/** The route being drawn (3A.2): solid and wider than the dashed paths ahead, so it reads as "not sent yet". */
function drawDraft(ctx: CanvasRenderingContext2D, view: Viewport, draft: MapDraft): void {
  const px = (p: Point) => worldToScreen(view, p);
  ctx.save();
  ctx.strokeStyle = draft.color;
  ctx.fillStyle = draft.color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (draft.line.length > 1) {
    path(ctx, draft.line.map(px), false);
    ctx.stroke();
  }
  if (draft.tail.length > 1) {
    // Not sent: drawn, but only as a hint of where the player was heading.
    ctx.save();
    ctx.globalAlpha = DRAFT_TAIL_ALPHA;
    path(ctx, draft.tail.map(px), false);
    ctx.stroke();
    ctx.restore();
  }
  const [sx, sy] = px(draft.line[0] ?? [0, 0]);
  ctx.beginPath();
  ctx.arc(sx, sy, 4, 0, 2 * Math.PI);
  ctx.fill();
  // A hold-short: a bar across the line. A crossing: a ring.
  ctx.lineWidth = 3;
  // The bar is outlined in the background color: on a line of its own color it would vanish.
  for (const p of draft.stop === null ? draft.holdShorts : [...draft.holdShorts, draft.stop]) {
    const [x, y] = px(p);
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.background;
    ctx.fillRect(x - 9, y - 3, 18, 6);
    ctx.strokeRect(x - 9, y - 3, 18, 6);
    ctx.restore();
  }
  for (const p of draft.crossings) {
    const [x, y] = px(p);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, 2 * Math.PI);
    ctx.stroke();
  }
  if (draft.failAt) {
    const [x, y] = px(draft.failAt);
    ctx.strokeStyle = DRAFT_FAIL_COLOR;
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 7);
    ctx.lineTo(x + 7, y + 7);
    ctx.moveTo(x + 7, y - 7);
    ctx.lineTo(x - 7, y + 7);
    ctx.stroke();
  }
  ctx.restore();
}

/** Every aircraft's data block as drawMap draws it: for drawing, and for click-to-select (hit.ts). */
export function aircraftBlocks(ctx: CanvasRenderingContext2D, aircraft: readonly MapAircraft[], view: Viewport): DataBlock[] {
  ctx.font = AIRCRAFT_FONT;
  const width = (text: string) => ctx.measureText(text).width;
  return aircraft.map((ac) => dataBlockLayout(ac, view, width));
}

/** A selected aircraft (PLAN 1.13, P.2): a ring round its shape and a frame round its data block, under both, in its color. */
function drawSelection(ctx: CanvasRenderingContext2D, ac: MapAircraft, view: Viewport, block: DataBlock | undefined, color: string): void {
  const [x, y] = worldToScreen(view, ac.nose);
  const k = aircraftScale(ac, view);
  const rad = ((ac.headingDeg ?? 0) * Math.PI) / 180;
  // The shape's middle: half its length back from the nose (the nose itself with no heading).
  const back = ac.headingDeg === null ? 0 : (ac.lengthM * k) / 2;
  const [cx, cy] = [x - Math.sin(rad) * back, y + Math.cos(rad) * back];
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, (Math.max(ac.lengthM, ac.wingspanM) * k) / 2 + 5, 0, 2 * Math.PI);
  ctx.stroke();
  if (block) {
    const { x: bx, y: by, widthPx, heightPx } = block.box;
    ctx.strokeRect(bx - widthPx / 2 - 3, by - heightPx / 2 - 1, widthPx + 6, heightPx + 2);
  }
}

function drawDataBlock(ctx: CanvasRenderingContext2D, ac: MapAircraft, block: DataBlock): void {
  const color = roleColor(ac.role);
  const [x, y] = [block.left - BLOCK_DX, block.baseline - BLOCK_DY];
  ctx.beginPath();
  ctx.moveTo(x + 3, y - 3);
  ctx.lineTo(block.left - 2, block.baseline + 6);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = AIRCRAFT_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  haloText(ctx, block.lines[0], block.left, block.baseline, color);
  haloText(ctx, block.lines[1], block.left, block.baseline + BLOCK_LINE_PX, color);
}

function path(ctx: CanvasRenderingContext2D, points: Point[], close: boolean): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}

function drawPlace(ctx: CanvasRenderingContext2D, place: ScenePlace, view: Viewport): void {
  const color = place.kind === 'hangar' ? PALETTE.hangar : place.kind === 'hardstand' ? PALETTE.hardstand : PALETTE.holding;
  if (place.outline) {
    path(ctx, place.outline.map((p) => worldToScreen(view, p)), true);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(place.kind === 'hangar' ? [] : [5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Spots: a ring each, sized like a parked aircraft (~60 m) but never smaller than 3 px.
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  for (const spot of place.spots) {
    const [x, y] = worldToScreen(view, spot);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, 30 * view.scale), 0, 2 * Math.PI);
    ctx.stroke();
  }
}

function drawRunway(ctx: CanvasRenderingContext2D, runway: SceneRunway, view: Viewport): void {
  const [a, b] = runway.ends.map((e) => worldToScreen(view, e.at));
  if (!a || !b) return;
  const width = Math.max(runway.widthM * view.scale, MIN_WIDTH_PX.runway);
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.strokeStyle = PALETTE.runway;
  ctx.lineWidth = width;
  ctx.stroke();
  if (view.scale >= 0.4) {
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = PALETTE.runwayCenterline;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active marking: a band along each side in the use's color. Both roles: departures on one
  // side, arrivals on the other. Plus a chevron at the end in use, pointing the way traffic goes.
  const active = runway.active;
  if (active) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const off = width / 2 + 3;
    const sides = bandColors(active.roles);
    sides.forEach((color, i) => {
      const s = i === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(a[0] + nx * off * s, a[1] + ny * off * s);
      ctx.lineTo(b[0] + nx * off * s, b[1] + ny * off * s);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    });
    const end = runway.ends.find((e) => e.designator === active.end);
    if (end) {
      const [x, y] = worldToScreen(view, end.at);
      const dx = end.along[0];
      const dy = -end.along[1];
      const size = Math.max(10, width * 1.2);
      // Chevron just inside the threshold, pointing along the runway.
      const tipX = x + dx * size * 2.2;
      const tipY = y + dy * size * 2.2;
      ctx.beginPath();
      ctx.moveTo(tipX - dx * size + -dy * size * 0.7, tipY - dy * size + dx * size * 0.7);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX - dx * size - -dy * size * 0.7, tipY - dy * size - dx * size * 0.7);
      ctx.strokeStyle = sides[0] ?? PALETTE.runwayCenterline;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
  ctx.lineCap = 'round';
}

function bandColors(roles: RunwayRole[]): string[] {
  const dep = roles.includes('departures');
  const arr = roles.includes('arrivals');
  if (dep && arr) return [RUNWAY_USE_COLOR.departures, RUNWAY_USE_COLOR.arrivals];
  const one = dep ? RUNWAY_USE_COLOR.departures : RUNWAY_USE_COLOR.arrivals;
  return [one, one];
}

/** Active runway end designators → their roles, to color their signs. */
function activeEndRoles(scene: Scene): Map<string, RunwayRole[]> {
  const map = new Map<string, RunwayRole[]>();
  for (const r of scene.runways) if (r.active) map.set(r.active.end, r.active.roles);
  return map;
}

function drawLabel(ctx: CanvasRenderingContext2D, label: PlacedLabel, activeRoles: RunwayRole[] | undefined): void {
  const kind: LabelKind = label.kind;
  ctx.font = LABEL_FONT[kind];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const left = label.x - label.widthPx / 2;
  const top = label.y - label.heightPx / 2;
  if (kind === 'runway' || kind === 'taxiway') {
    if (kind === 'runway' && activeRoles && activeRoles.length > 0) {
      // An active end's sign in its use's color(s): split left/right when it has both.
      const colors = bandColors(activeRoles);
      ctx.fillStyle = colors[0] ?? PALETTE.runwaySign;
      ctx.fillRect(left, top, label.widthPx / 2, label.heightPx);
      ctx.fillStyle = colors[1] ?? PALETTE.runwaySign;
      ctx.fillRect(left + label.widthPx / 2, top, label.widthPx / 2, label.heightPx);
      ctx.fillStyle = '#000000';
    } else {
      ctx.fillStyle = kind === 'runway' ? PALETTE.runwaySign : PALETTE.taxiwaySign;
      ctx.fillRect(left, top, label.widthPx, label.heightPx);
      ctx.strokeStyle = kind === 'runway' ? PALETTE.runwaySignText : PALETTE.taxiwaySignText;
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, top + 0.5, label.widthPx - 1, label.heightPx - 1);
      ctx.fillStyle = kind === 'runway' ? PALETTE.runwaySignText : PALETTE.taxiwaySignText;
    }
    ctx.fillText(label.text, label.x, label.y + 0.5);
    return;
  }
  const color = kind === 'place' || kind === 'terminal' ? PALETTE.labelText : PALETTE.labelDim;
  haloText(ctx, label.text, label.x, label.y, color);
}

function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PALETTE.halo;
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawAircraft(ctx: CanvasRenderingContext2D, ac: MapAircraft, view: Viewport): void {
  // The shape lies back from the nose along the body's heading (outline.ts): it turns about its
  // main gear, as the sim's footprint does.
  const outline = aircraftOutline(ac, view);
  if (outline) {
    path(ctx, outline, true);
  } else {
    const [x, y] = worldToScreen(view, ac.nose);
    ctx.beginPath();
    ctx.arc(x, y, aircraftMarkerRadius(ac, view), 0, 2 * Math.PI);
  }
  ctx.fillStyle = roleColor(ac.role);
  ctx.fill();
  ctx.strokeStyle = PALETTE.halo;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (ac.tug === 'towing' && ac.headingDeg !== null) drawTug(ctx, ac, view);
  if (ac.alert) drawAlert(ctx, ac, view);
}

/** Just crossed a runway without approval (3B.9): a red ring round it, as wide as its span. */
const ALERT_COLOR = '#ff4d4d';
function drawAlert(ctx: CanvasRenderingContext2D, ac: MapAircraft, view: Viewport): void {
  const [x, y] = worldToScreen(view, ac.nose);
  const k = aircraftScale(ac, view);
  const rad = ((ac.headingDeg ?? 0) * Math.PI) / 180;
  // Centred half a length back from the nose, along the heading (screen y runs down).
  const [cx, cy] = [x - Math.sin(rad) * (ac.lengthM / 2) * k, y + Math.cos(rad) * (ac.lengthM / 2) * k];
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(Math.max(ac.lengthM, ac.wingspanM) * 0.6 * k, 10), 0, 2 * Math.PI);
  ctx.strokeStyle = ALERT_COLOR;
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** The player's tug (3A.8): a small box just ahead of the nose, on its towbar, along the heading. */
const TUG_COLOR = '#f2c230';
const TUG = { gapM: 3, lengthM: 6, widthM: 3 };
function drawTug(ctx: CanvasRenderingContext2D, ac: MapAircraft, view: Viewport): void {
  const [x, y] = worldToScreen(view, ac.nose);
  const k = aircraftScale(ac, view);
  const rad = ((ac.headingDeg ?? 0) * Math.PI) / 180;
  // Screen y runs down: ahead along the heading is (+sin, -cos); across it, (cos, sin).
  const [ax, ay] = [Math.sin(rad), -Math.cos(rad)];
  const [cx, cy] = [Math.cos(rad), Math.sin(rad)];
  const at = (along: number, across: number): [number, number] => [x + (ax * along + cx * across) * k, y + (ay * along + cy * across) * k];
  const [near, far, half] = [TUG.gapM, TUG.gapM + TUG.lengthM, TUG.widthM / 2];
  ctx.beginPath();
  ctx.moveTo(...at(0, 0));
  ctx.lineTo(...at(near, 0));
  ctx.strokeStyle = TUG_COLOR;
  ctx.lineWidth = 1;
  ctx.stroke();
  path(ctx, [at(near, -half), at(far, -half), at(far, half), at(near, half)], true);
  ctx.fillStyle = TUG_COLOR;
  ctx.fill();
  ctx.strokeStyle = PALETTE.halo;
  ctx.stroke();
}
