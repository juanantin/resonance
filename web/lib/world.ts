// The city: RESONANCE as an isometric night grid drawn in code (PixiJS), brought to life.
// Concentric sound-wave ring roads spread out from the Core; five districts sit on them, each a
// town of towers around its beacon. Every tower on chain stands on its own plot (nearest its
// district's beacon first, like the NFT's plot number), shaped by its style (spire, stack, dome)
// and one floor taller per level. Light trails race round the rings; a supply run sends a pulse
// from the Core to each district that got its token. Nothing here decides game state: it only
// draws what the store holds. Same public API as ELYSION's RingScene.

import { Application, Container, Graphics, Sprite, Texture } from "pixi.js";
import { DISTRICTS, levelForUsd } from "./config";
import type { Building } from "./store";

export type Theme = "light" | "dark";
export interface RingCallbacks {
  onSelect: (id: number | null) => void;
  onColony?: (colony: number | null) => void;
}

const hex = (c: string) => parseInt(c.slice(1), 16);
const INK = DISTRICTS.map((d) => hex(d.colour));
const HOT = 0xff7a3d, WARM = 0xffb36b, ICE = 0x8fd3ff, COOL = 0x3d8bff;
/** Blend two 0xRRGGBB colours (t = 0 → a, 1 → b). */
const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => { const x = (a >> s) & 255, y = (b >> s) & 255; return Math.round(x + (y - x) * t) << s; };
  return ch(16) | ch(8) | ch(0);
};

/** Lighting. Night is the city lit up from inside; day is a bright, sunlit grid with cast
 *  shadows, glass that reflects the sky and the district colours carried by crowns and windows. */
interface Palette {
  day: boolean;
  sky: [number, number][]; // gradient stops, top (0) to bottom (1)
  ground: number; groundEdge: number; road: number; lane: number; laneA: number;
  plaza: number; plazaRim: number;
  left: [number, number]; right: [number, number]; top: number; edge: number; edgeA: number;
  winOff: number; lit: number; warm: number; tint: number; tintAmt: number;
  glow: number; shadow: number; shadowA: number; ringA: number;
}
const PAL: Record<Theme, Palette> = {
  dark: {
    day: false,
    sky: [[0, 0x02040a], [0.38, 0x070c1d], [0.62, 0x101a3c], [0.74, 0x1b1636], [1, 0x05070d]],
    ground: 0x0a1020, groundEdge: 0x1f2a45, road: 0x0d1428, lane: 0x8fa8d8, laneA: 0.07,
    plaza: 0x141d36, plazaRim: 0x131a30,
    left: [0x0b1122, 0x18213c], right: [0x141c33, 0x26314f], top: 0xc9d4ea, edge: 0x9fb4dc, edgeA: 0.35,
    winOff: 0x0a1020, lit: 0.58, warm: 0xffd9a8, tint: 0xffffff, tintAmt: 0.1,
    glow: 1, shadow: 0x000000, shadowA: 0.45, ringA: 1,
  },
  light: {
    day: true,
    sky: [[0, 0x3f7fe0], [0.3, 0x7fb4fb], [0.55, 0xc8e0ff], [0.7, 0xffe7cf], [1, 0xf6efe6]],
    ground: 0xd3dbe5, groundEdge: 0xa9b6c8, road: 0x9eaabd, lane: 0x50607e, laneA: 0.12,
    plaza: 0xf2f5f9, plazaRim: 0xeaeff5,
    left: [0x8593ad, 0xb8c3d6], right: [0xc4cede, 0xeef2f8], top: 0xffffff, edge: 0xffffff, edgeA: 0.8,
    winOff: 0x4d6488, lit: 0.42, warm: 0xe6f3ff, tint: 0xffffff, tintAmt: 0.4,
    glow: 0.16, shadow: 0x26304a, shadowA: 0.22, ringA: 0.75,
  },
};

// ─────────── layout (flat ground units; one plot = P) ───────────
const P = 112;
const K = Math.SQRT1_2;
/** Flat ground point → isometric screen point (world container space). A ground circle of
 *  radius r is an ellipse r wide and r/2 tall on screen. */
const iso = (fx: number, fy: number) => ({ x: (fx - fy) * K, y: (fx + fy) * K * 0.5 });
const SPREAD = 1.12;
/** District centres in plots (index = contract district id), on a ring around the Core. */
export const COLONY_POS: [number, number][] = ([
  [-23.3, -2.1], // Velocity (upper left on screen)
  [-2.1, -23.3], // Echo (upper right)
  [21.2, -9.9], // Harmonic (right)
  [-9.9, 21.2], // Pulse (left)
  [18.4, 18.4], // Frequency (bottom)
] as [number, number][]).map(([x, y]) => [x * SPREAD, y * SPREAD] as [number, number]);
const LANDMARK_CLEAR = 3.4;
/** Towers sit in blocks of 3 × 3 with a lane around each block (every fourth row is lane). */
const BLOCK = 4;
/** An empty band between neighbouring districts, so each reads as its own town. */
const BELT = 4;
const GRID = 62;
const CORE_CLEAR = 4.6;
const isLane = (x: number, y: number, c: number) => {
  const m = (v: number) => ((v % BLOCK) + BLOCK) % BLOCK;
  return m(x - Math.round(COLONY_POS[c][0])) === 0 || m(y - Math.round(COLONY_POS[c][1])) === 0;
};
function territory(x: number, y: number) {
  let best = 0, d1 = Infinity, d2 = Infinity;
  COLONY_POS.forEach(([cx, cy], i) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
  });
  return { c: best, d: d1, margin: d2 - d1 };
}
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917);
    return (s >>> 0) / 4294967296;
  };
}
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** Plots of each district in plot units, nearest the beacon first. Deterministic. */
const PLOTS: [number, number][][] = (() => {
  const out: [number, number][][] = COLONY_POS.map(() => []);
  const cells: { x: number; y: number; c: number; d: number }[] = [];
  const j = rng(77);
  for (let x = -GRID; x <= GRID; x++) {
    for (let y = -GRID; y <= GRID; y++) {
      if (Math.hypot(x, y) < CORE_CLEAR + 1.5) continue;
      const { c: best, d: bd, margin } = territory(x, y);
      if (bd < LANDMARK_CLEAR || margin < BELT || isLane(x, y, best)) continue;
      if (COLONY_POS.some(([cx, cy]) => segDist(x, y, 0, 0, cx, cy) < 0.9)) continue; // avenues
      cells.push({ x: x + (j() - 0.5) * 0.12, y: y + (j() - 0.5) * 0.12, c: best, d: bd });
    }
  }
  cells.sort((a, b) => a.d - b.d);
  for (const k of cells) out[k.c].push([k.x, k.y]);
  return out;
})();
function plotAt(c: number, p: number): [number, number] {
  const l = PLOTS[c];
  if (p < l.length) return l[p];
  const k = p - l.length, a = k * 2.399963, r = GRID * 0.62 + Math.sqrt(k), [cx, cy] = COLONY_POS[c];
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
}
const plotScreen = (c: number, p: number) => { const [x, y] = plotAt(c, p); return iso(x * P, y * P); };
const colonyScreen = (c: number) => iso(COLONY_POS[c][0] * P, COLONY_POS[c][1] * P);
/** Ring roads (ground radii, in world units). */
const RINGS = Array.from({ length: 11 }, (_, i) => (6 + i * 5.2) * P);

/** Floors drawn for a level (one per level, capped so the map stays readable; the card shows the real level). */
const floorsFor = (level: number) => Math.min(14, 2 + level);

interface Home { id: number; sprite: Sprite; x: number; y: number; level: number; key: string; rise: number; bump: number; mine: boolean }
interface Trail { r: number; a: number; v: number; len: number; hot: boolean }

export class RingScene {
  private app!: Application;
  private host!: HTMLElement;
  private alive = true;
  private ready = false;
  private reduced = false;
  private phone = false;
  private tex = new Map<string, { t: Texture; ax: number; ay: number }>();
  private bg = new Graphics();
  private world = new Container();
  private ground = new Container();
  private objects = new Container();
  private fxLayer = new Container();
  private glowLayer = new Container();
  private trailG = new Graphics();
  private homes = new Map<number, Home>();
  private trails: Trail[] = [];
  private beacons: Graphics[] = [];
  private fx: { o: Container; t: number; life: number; step: (o: Container, p: number) => void }[] = [];
  private selRing = new Graphics();
  private mineRings = new Graphics();
  private leaderGlow = new Graphics();
  private labels: { el: HTMLElement | null; at: () => { x: number; y: number } }[] = [];
  private inscriptions: { el: HTMLElement; x: number; y: number; start: number; life: number }[] = [];
  private inscriptionHost: HTMLElement | null = null;
  private pending: { b: Building[]; animate: boolean; me: string } | null = null;
  private me = "";
  private selected: number | null = null;
  private leader = -1;
  private theme: Theme = "dark";
  private pal: Palette = PAL.dark;
  private landmarks: Container[] = [];
  private fly: { x0: number; y0: number; s0: number; x1: number; y1: number; s1: number; start: number; dur: number } | null = null;
  private drag: { x: number; y: number; wx: number; wy: number; moved: boolean } | null = null;
  private pinch: { d: number; s: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private t = 0;

  constructor(private cb: RingCallbacks) {}

  /** Returns false when this device can't draw WebGL (the HTML game still works). */
  init(el: HTMLElement, theme: Theme): boolean {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) return false;
    this.host = el;
    this.theme = theme;
    this.phone = el.clientWidth < 700;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.labels = [{ el: null, at: () => ({ x: 0, y: -560 }) }, ...COLONY_POS.map((_, i) => ({ el: null, at: () => { const p = colonyScreen(i); return { x: p.x, y: p.y - 420 }; } }))];
    this.start().catch((e) => console.error("world failed to start", e));
    return true;
  }

  private async start() {
    const app = (this.app = new Application());
    await app.init({ resizeTo: this.host, backgroundAlpha: 0, antialias: true, resolution: Math.min(devicePixelRatio, this.phone ? 1.5 : 2), autoDensity: true, preference: "webgl" });
    if (!this.alive) { app.destroy(true); return; }
    this.host.appendChild(app.canvas);
    app.canvas.style.touchAction = "none";
    app.stage.addChild(this.bg, this.world);
    this.world.addChild(this.ground, this.trailG, this.mineRings, this.selRing, this.leaderGlow, this.objects, this.glowLayer, this.fxLayer);
    this.objects.sortableChildren = true;
    this.glowLayer.blendMode = "add";
    this.trailG.blendMode = "add";
    this.buildTrails();
    this.setTheme(this.theme);
    this.starting = true;
    this.home(true);
    this.starting = false;
    this.bindInput();
    app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    if (this.pendingView) { const [x, y, s] = this.pendingView; this.pendingView = null; this.view(x, y, s, true); }
    if (this.pending) { const p = this.pending; this.pending = null; this.sync(p.b, false, p.me); }
    app.renderer.on("resize", () => this.drawSky());
    this.drawSky();
  }

  destroy() {
    this.alive = false;
    if (this.ready) this.app.destroy(true, { children: true });
    this.inscriptions.forEach((i) => i.el.remove());
  }

  // ─────────── the sky (screen space) ───────────
  private drawSky() {
    const w = this.host.clientWidth, h = this.host.clientHeight, g = this.bg.clear(), p = this.pal;
    // a smooth vertical gradient, drawn as thin bands
    const N = 64;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      let k = 0;
      while (k < p.sky.length - 2 && t > p.sky[k + 1][0]) k++;
      const [t0, c0] = p.sky[k], [t1, c1] = p.sky[k + 1];
      g.rect(0, (h * i) / N, w, h / N + 1).fill(mix(c0, c1, Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))));
    }
    const r = rng(5);
    if (p.day) {
      // the sun high on the left (shadows fall down and to the right), haze and soft clouds
      const sx = w * 0.16, sy = h * 0.12;
      for (let i = 0; i < 12; i++) g.circle(sx, sy, 40 + i * 34).fill({ color: 0xfff4dc, alpha: 0.07 });
      g.circle(sx, sy, 34).fill({ color: 0xfffaf0, alpha: 0.95 });
      for (let i = 0; i < 10; i++) g.ellipse(w / 2, h * 0.46, w * (0.95 - i * 0.05), h * (0.12 - i * 0.008)).fill({ color: 0xffffff, alpha: 0.05 });
      for (let c = 0; c < 9; c++) {
        const cx = r() * w, cy = h * (0.06 + r() * 0.3), s = 0.6 + r() * 0.9;
        for (let k = 0; k < 7; k++) g.ellipse(cx + (r() - 0.5) * 160 * s, cy + (r() - 0.5) * 18 * s, (50 + r() * 60) * s, (14 + r() * 12) * s).fill({ color: 0xffffff, alpha: 0.16 + r() * 0.12 });
      }
    } else {
      // a horizon glow behind the far districts, cool above, warm low, and faint aurora bands
      for (let i = 0; i < 14; i++) g.ellipse(w / 2, h * 0.36, w * (0.9 - i * 0.04), h * (0.22 - i * 0.012)).fill({ color: i < 7 ? COOL : HOT, alpha: 0.022 });
      for (let b = 0; b < 3; b++) for (let i = 0; i < 6; i++) g.ellipse(w * (0.25 + b * 0.25), h * (0.14 + b * 0.05), w * (0.3 - i * 0.03), h * (0.05 - i * 0.006)).fill({ color: [COOL, 0xc7a6ff, ICE][b], alpha: 0.02 });
      for (let i = 0; i < 260; i++) {
        const x = r() * w, y = r() * r() * h * 0.55, s = r() * 1.2 + 0.25, a = 0.15 + r() * 0.6;
        g.circle(x, y, s).fill({ color: r() < 0.15 ? 0xffe3c4 : 0xcfe3ff, alpha: a });
        if (s > 1.25) g.circle(x, y, s * 3.5).fill({ color: 0xcfe3ff, alpha: 0.05 });
      }
    }
  }

  // ─────────── building the world ───────────
  private buildGround() {
    const g = new Graphics(), p = this.pal;
    const R = (GRID + 8) * P;
    g.ellipse(0, 0, R, R / 2).fill(p.ground);
    // soft rim fading into the sky
    for (let i = 1; i < 10; i++) g.ellipse(0, 0, R + i * 90, (R + i * 90) / 2).stroke({ width: 90, color: p.ground, alpha: 0.55 - i * 0.055 });
    g.ellipse(0, 0, R, R / 2).stroke({ width: 4, color: p.groundEdge });
    // each district's ground carries a faint wash of its colour, and its block lanes
    COLONY_POS.forEach(([cx, cy], i) => {
      const c = iso(cx * P, cy * P);
      for (let k = 0; k < 7; k++) { const r = (15 - k * 1.8) * P; g.ellipse(c.x, c.y, r, r / 2).fill({ color: INK[i], alpha: p.day ? 0.05 : 0.025 }); }
      const RR = 12, x0 = Math.round(cx), y0 = Math.round(cy);
      for (let k = -3; k <= 3; k++) {
        const o = k * BLOCK, half = Math.sqrt(Math.max(0, RR * RR - o * o));
        if (half < 1) continue;
        const a1 = iso((x0 + o) * P, (y0 - half) * P), b1 = iso((x0 + o) * P, (y0 + half) * P);
        const a2 = iso((x0 - half) * P, (y0 + o) * P), b2 = iso((x0 + half) * P, (y0 + o) * P);
        g.moveTo(a1.x, a1.y).lineTo(b1.x, b1.y).stroke({ width: 18, color: p.road, alpha: p.day ? 0.5 : 0.6 });
        g.moveTo(a2.x, a2.y).lineTo(b2.x, b2.y).stroke({ width: 18, color: p.road, alpha: p.day ? 0.5 : 0.6 });
        g.moveTo(a1.x, a1.y).lineTo(b1.x, b1.y).stroke({ width: 1.5, color: p.lane, alpha: p.laneA * 2 });
        g.moveTo(a2.x, a2.y).lineTo(b2.x, b2.y).stroke({ width: 1.5, color: p.lane, alpha: p.laneA * 2 });
      }
    });
    // the sound-wave ring roads: asphalt, a coloured glow and a bright centre line
    RINGS.forEach((r, i) => {
      const hot = i % 2 === 1;
      g.ellipse(0, 0, r, r / 2).stroke({ width: 34, color: p.road, alpha: p.day ? 0.85 : 0.9 });
      g.ellipse(0, 0, r, r / 2).stroke({ width: hot ? 14 : 10, color: hot ? HOT : COOL, alpha: (hot ? 0.34 : 0.24) * p.ringA });
      g.ellipse(0, 0, r, r / 2).stroke({ width: 2, color: p.day ? (hot ? HOT : COOL) : hot ? WARM : ICE, alpha: p.day ? 0.7 : 0.55 });
    });
    // avenues: from the Core to each district's beacon
    COLONY_POS.forEach(([cx, cy], i) => {
      const q = iso(cx * P, cy * P);
      g.moveTo(0, 0).lineTo(q.x, q.y).stroke({ width: 40, color: p.road, alpha: 0.9 });
      g.moveTo(0, 0).lineTo(q.x, q.y).stroke({ width: 26, color: INK[i], alpha: p.day ? 0.16 : 0.12 });
      g.moveTo(0, 0).lineTo(q.x, q.y).stroke({ width: 3, color: INK[i], alpha: p.day ? 0.85 : 0.6 });
    });
    // plazas: a disc under each beacon and the Core
    g.ellipse(0, 0, CORE_CLEAR * P, (CORE_CLEAR * P) / 2).fill({ color: p.plaza, alpha: 0.95 }).stroke({ width: 4, color: WARM, alpha: 0.7 });
    g.ellipse(0, 0, CORE_CLEAR * P * 0.7, (CORE_CLEAR * P * 0.7) / 2).stroke({ width: 2, color: WARM, alpha: 0.35 });
    COLONY_POS.forEach(([cx, cy], i) => {
      const q = iso(cx * P, cy * P), r = (LANDMARK_CLEAR - 0.6) * P;
      g.ellipse(q.x, q.y, r, r / 2).fill({ color: p.plazaRim, alpha: 0.95 }).stroke({ width: 4, color: INK[i], alpha: 0.75 });
      g.ellipse(q.x, q.y, r * 0.62, r * 0.31).stroke({ width: 2, color: INK[i], alpha: 0.4 });
    });
    this.ground.addChild(g);
  }

  /** A shadow at the foot of a box: a soft contact shadow, and in daylight one cast down-right. */
  private shadow(g: Graphics, w: number, h: number, cap = 170) {
    const p = this.pal, hw = w * 0.866, hh = w * 0.5;
    if (p.day) {
      const dx = Math.min(h * 0.6, cap), dy = dx * 0.5;
      g.poly([0, -2 * hh, hw, -hh, hw + dx, -hh + dy, dx, dy, -hw + dx, -hh + dy, -hw, -hh]).fill({ color: p.shadow, alpha: p.shadowA });
    }
    g.ellipse(0, -hh + 2, w * 1.2, w * 0.62).fill({ color: p.shadow, alpha: p.shadowA * 0.8 });
    g.ellipse(0, -hh + 1, w * 0.95, w * 0.5).fill({ color: p.shadow, alpha: p.shadowA * 0.6 });
  }

  /** Draws an isometric box: shaded left and right faces with a grid of windows (some lit),
   *  a crown band in the district colour, a lit top and bright edges. Origin at the front bottom corner. */
  private box(g: Graphics, w: number, h: number, ink: number, seed: number, top?: number, dim = false) {
    const p = this.pal, hw = w * 0.866, hh = w * 0.5;
    const bands = 10;
    for (let i = 0; i < bands; i++) {
      const y0 = (-h * i) / bands, y1 = (-h * (i + 1)) / bands - 0.6, f = i / (bands - 1);
      g.poly([0, y0, -hw, -hh + y0, -hw, -hh + y1, 0, y1]).fill(mix(p.left[0], p.left[1], f));
      g.poly([0, y0, hw, -hh + y0, hw, -hh + y1, 0, y1]).fill(mix(p.right[0], p.right[1], f));
    }
    // windows, floor by floor
    const r = rng(seed), fh = 9, cols = Math.max(2, Math.round(w / 9));
    const lit = dim ? p.lit * 0.5 : p.lit, glass = mix(ink, p.tint, p.tintAmt);
    for (let k = 7; k < h - 13; k += fh) {
      for (const side of [-1, 1]) {
        const X = (u: number) => side * hw * u, Y = (u: number, z: number) => -hh * u - z;
        for (let c = 0; c < cols; c++) {
          const u0 = (c + 0.2) / cols, u1 = (c + 0.8) / cols, on = r() < lit;
          const col = on ? (r() < 0.22 ? p.warm : glass) : p.winOff;
          const a = on ? (side > 0 ? 1 : 0.72) : p.day ? 0.55 : 0.9;
          g.poly([X(u0), Y(u0, k), X(u1), Y(u1, k), X(u1), Y(u1, k + 5), X(u0), Y(u0, k + 5)]).fill({ color: col, alpha: a });
        }
      }
    }
    // the crown: a band of district colour round the top floor
    for (const side of [-1, 1]) {
      const X = (u: number) => side * hw * u, Y = (u: number, z: number) => -hh * u - z;
      g.poly([X(0), Y(0, h - 9), X(1), Y(1, h - 9), X(1), Y(1, h - 3), X(0), Y(0, h - 3)]).fill({ color: ink, alpha: side > 0 ? 1 : 0.75 });
    }
    g.poly([0, -h, -hw, -hh - h, 0, -2 * hh - h, hw, -hh - h]).fill(top ?? p.top).stroke({ width: 1.5, color: ink, alpha: 0.85 });
    // light catching the front edge and the two top edges
    g.moveTo(0, 0).lineTo(0, -h).stroke({ width: 1.5, color: p.edge, alpha: p.edgeA });
    g.moveTo(-hw, -hh - h).lineTo(0, -h).lineTo(hw, -hh - h).stroke({ width: 1.5, color: p.edge, alpha: p.edgeA });
  }

  /** A small light at the tip of an antenna: a halo at night, a red aircraft light by day. */
  private tipLight(g: Graphics, x: number, y: number, r: number, ink: number) {
    if (this.pal.day) { g.circle(x, y, r * 0.8).fill(0xff5a4a); return; }
    for (let k = 0; k < 4; k++) g.circle(x, y, r * (1.6 + k * 0.9)).fill({ color: ink, alpha: 0.12 });
    g.circle(x, y, r).fill(0xffffff);
  }

  /** A tower's picture, cached per district, style and floor count. */
  private towerTex(d: number, style: number, floors: number) {
    const key = `${d}-${style}-${floors}`;
    const hit = this.tex.get(key);
    if (hit) return hit;
    const g = new Graphics();
    const ink = INK[d], seed = d * 1000 + style * 100 + floors;
    const fh = 9;
    if (style === 0) {
      // spire: slim and tall, an antenna with a light
      const h = 30 + floors * fh * 1.25, tip = -h - 22 - 26 - floors * 2;
      this.shadow(g, 22, h + 30);
      this.box(g, 22, h, ink, seed);
      g.moveTo(0, -h - 22).lineTo(0, tip).stroke({ width: 3, color: this.pal.day ? 0x6a7894 : ink });
      this.tipLight(g, 0, tip, 4, ink);
    } else if (style === 1) {
      // stack: a wide block with a narrower one on top
      const h = 18 + floors * fh * 0.8, h2 = 10 + floors * 3;
      this.shadow(g, 40, h + h2);
      this.box(g, 40, h, ink, seed);
      const g2 = new Graphics();
      this.box(g2, 26, h2, ink, seed + 7);
      g2.position.set(0, -h - 12);
      g.addChild(g2);
    } else {
      // dome: a block crowned with a glass dome in the district's colour
      const h = 18 + floors * fh;
      this.shadow(g, 32, h + 30);
      this.box(g, 32, h, ink, seed, undefined, true);
      g.ellipse(0, -h - 16, 24, 12).fill({ color: mix(ink, 0x000000, 0.25), alpha: 0.95 });
      g.ellipse(0, -h - 22, 18, 14).fill({ color: ink, alpha: this.pal.day ? 0.8 : 0.6 }).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
      g.ellipse(-6, -h - 28, 6, 4).fill({ color: 0xffffff, alpha: 0.55 });
    }
    const b = g.getLocalBounds();
    const t = this.app.renderer.generateTexture({ target: g, resolution: 2 });
    const entry = { t, ax: -b.x / b.width, ay: -b.y / b.height };
    g.destroy({ children: true });
    this.tex.set(key, entry);
    return entry;
  }

  private add(s: Container, x: number, y: number) {
    s.position.set(x, y);
    s.zIndex = y;
    this.objects.addChild(s);
    return s;
  }

  private buildLandmarks() {
    const p = this.pal;
    // the Core: the tallest spire in the city, at the centre of every ring
    const core = new Graphics();
    this.shadow(core, 70, 760, 600);
    this.box(core, 70, 520, WARM, 9001, mix(p.top, WARM, 0.18));
    core.moveTo(0, -560).lineTo(0, -760).stroke({ width: 6, color: WARM });
    this.tipLight(core, 0, -760, 10, WARM);
    this.add(core, 0, 60);
    const halo = new Graphics();
    for (let i = 0; i < 8; i++) halo.circle(0, -420, 90 + i * 40).fill({ color: HOT, alpha: 0.05 });
    this.glowLayer.addChild(halo);
    this.landmarks.push(core, halo);
    // a beacon per district
    COLONY_POS.forEach((_, i) => {
      const q = colonyScreen(i);
      const b = new Graphics();
      this.shadow(b, 46, 430, 420);
      this.box(b, 46, 300, INK[i], 9100 + i);
      b.moveTo(0, -330).lineTo(0, -430).stroke({ width: 4, color: INK[i] });
      this.tipLight(b, 0, -430, 7, INK[i]);
      this.add(b, q.x, q.y + 40);
      const glow = new Graphics();
      for (let k = 0; k < 6; k++) glow.circle(q.x, q.y - 300, 50 + k * 30).fill({ color: INK[i], alpha: 0.05 });
      this.glowLayer.addChild(glow);
      this.beacons.push(glow);
      this.landmarks.push(b, glow);
    });
    this.selRing.visible = false;
  }

  private buildTrails() {
    const r = rng(12);
    const n = this.phone ? 18 : 34;
    for (let i = 0; i < n; i++) {
      this.trails.push({ r: RINGS[1 + Math.floor(r() * (RINGS.length - 1))], a: r() * Math.PI * 2, v: (0.12 + r() * 0.18) * (r() < 0.5 ? -1 : 1), len: 0.12 + r() * 0.25, hot: r() < 0.4 });
    }
  }

  // ─────────── towers ───────────
  /** Draw every building the store holds. New towers rise; towers that gained a level grow. */
  sync(buildings: Building[], animate: boolean, me = this.me) {
    if (!this.ready) { this.pending = { b: buildings, animate, me }; return; }
    this.me = me;
    const seen = new Set<number>();
    for (const b of buildings) {
      seen.add(b.id);
      const level = levelForUsd(b.claimedUsd);
      const key = `${b.district}-${b.style}-${floorsFor(level)}`;
      const mine = !!me && b.owner.toLowerCase() === me.toLowerCase();
      let h = this.homes.get(b.id);
      if (h && h.key !== key) {
        const tx = this.towerTex(b.district, b.style, floorsFor(level));
        h.sprite.texture = tx.t;
        h.sprite.anchor.set(tx.ax, tx.ay);
        h.key = key;
      }
      if (!h) {
        const tx = this.towerTex(b.district, b.style, floorsFor(level));
        const s = new Sprite(tx.t);
        s.anchor.set(tx.ax, tx.ay);
        const p = plotScreen(b.district, b.plot);
        h = { id: b.id, sprite: s, x: p.x, y: p.y, level, key, rise: animate && !this.reduced ? 0 : 1, bump: 0, mine };
        this.add(s, p.x, p.y);
        this.homes.set(b.id, h);
        if (animate && !this.reduced) this.ripple(p.x, p.y, INK[b.district]);
      } else if (level > h.level && animate && !this.reduced) {
        h.bump = 1;
        this.sparkle(h.x, h.y - 70, INK[b.district], 22);
      }
      h.level = level;
      h.mine = mine;
      this.applyHome(h);
    }
    for (const [id, h] of this.homes) if (!seen.has(id)) { h.sprite.destroy(); this.homes.delete(id); }
    this.drawMine();
    this.lights();
    if (this.selected) this.placeSel(this.selected);
  }

  private applyHome(h: Home) {
    const e = h.rise < 1 ? 1 - Math.pow(1 - h.rise, 3) : 1;
    const b = h.bump > 0 ? 1 + Math.sin(h.bump * Math.PI) * 0.08 : 1;
    h.sprite.scale.set(0.5 * (0.7 + 0.3 * e), 0.5 * e * b);
    h.sprite.alpha = Math.min(1, 0.3 + e);
  }

  private drawMine() {
    const g = this.mineRings.clear();
    for (const h of this.homes.values()) if (h.mine) g.ellipse(h.x, h.y - 6, 40, 20).stroke({ width: 3, color: WARM, alpha: 0.95 });
  }

  reset() {
    this.select(null);
    this.home(true);
  }

  // ─────────── effects ───────────
  private ripple(x: number, y: number, color: number) {
    const g = new Graphics();
    g.position.set(x, y);
    this.fxLayer.addChild(g);
    this.fx.push({ o: g, t: 0, life: 1.2, step: (o, q) => { (o as Graphics).clear().ellipse(0, 0, 20 + q * 90, 10 + q * 45).stroke({ width: 3 * (1 - q) + 1, color, alpha: 0.9 * (1 - q) }); } });
  }

  private sparkle(x: number, y: number, color: number, n: number) {
    if (this.reduced) return;
    const c = new Container();
    const parts: { g: Graphics; vx: number; vy: number }[] = [];
    for (let i = 0; i < n; i++) {
      const g = new Graphics().rect(-1.5, -6, 3, 12).fill(i % 3 ? color : 0xffffff);
      c.addChild(g);
      parts.push({ g, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 160 });
    }
    c.position.set(x, y);
    this.fxLayer.addChild(c);
    this.fx.push({ o: c, t: 0, life: 1.4, step: (o, p) => { parts.forEach((q) => { q.g.position.set(q.vx * p, q.vy * p + 120 * p * p); }); o.alpha = 1 - p; } });
  }

  /** A pulse wave over a district, and a comet down its avenue from the Core. */
  private pulse(c: number) {
    const p = colonyScreen(c), col = INK[c];
    const g = new Graphics();
    g.position.set(p.x, p.y);
    this.fxLayer.addChild(g);
    this.fx.push({ o: g, t: 0, life: 2.4, step: (o, q) => { const gg = (o as Graphics).clear(); for (let k = 0; k < 3; k++) { const u = Math.max(0, q - k * 0.15); gg.ellipse(0, 0, 80 + u * 620, 40 + u * 310).stroke({ width: 6 * (1 - u) + 1, color: k === 1 ? 0xffffff : col, alpha: 0.85 * (1 - u) }); } } });
    this.sparkle(p.x, p.y - 300, col, 36);
  }

  /** A purchase: comets fly from the Core to every district that got its token, then pulse. */
  celebrate(colonies: number[]) {
    if (!this.ready || !colonies.length) return;
    if (this.reduced) { colonies.forEach((c) => this.pulse(c)); return; }
    colonies.forEach((c, i) => {
      const to = colonyScreen(c), col = INK[c];
      const g = new Graphics();
      this.fxLayer.addChild(g);
      let fired = false;
      this.fx.push({
        o: g, t: -i * 0.25, life: 1.6, step: (o, q) => {
          const e = 1 - Math.pow(1 - Math.max(0, q), 2.2);
          const x = to.x * e, y = -420 * (1 - e) + to.y * e - Math.sin(e * Math.PI) * 260;
          const gg = (o as Graphics).clear();
          for (let k = 0; k < 8; k++) { const ee = Math.max(0, e - k * 0.025); gg.circle(to.x * ee, -420 * (1 - ee) + to.y * ee - Math.sin(ee * Math.PI) * 260, 14 - k * 1.5).fill({ color: k ? col : 0xffffff, alpha: 1 - k * 0.11 }); }
          void x; void y;
          if (q >= 0.98 && !fired) { fired = true; this.pulse(c); }
        },
      });
    });
  }

  burstAt(id: number) {
    const h = this.homes.get(id);
    if (h) this.sparkle(h.x, h.y - 80, WARM, 26);
  }

  setLeader(c: number) {
    this.leader = c;
    this.drawLeader();
  }
  private drawLeader() {
    const g = this.leaderGlow.clear();
    if (this.leader < 0) return;
    const p = colonyScreen(this.leader), r = LANDMARK_CLEAR * P;
    g.ellipse(p.x, p.y, r, r / 2).stroke({ width: 6, color: WARM, alpha: 0.85 });
    g.ellipse(p.x, p.y, r * 1.1, r * 0.55).stroke({ width: 2, color: WARM, alpha: 0.5 });
  }

  /** Dark is the city at night (the default); light is the same city in full daylight. The
   *  whole scene is redrawn in the new light: sky, ground, landmarks and every tower picture. */
  setTheme(theme: Theme) {
    this.theme = theme;
    if (!this.app) return;
    this.pal = PAL[theme];
    this.ground.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.buildGround();
    this.landmarks.forEach((o) => o.destroy({ children: true }));
    this.landmarks = [];
    this.beacons = [];
    this.buildLandmarks();
    const old = [...this.tex.values()];
    this.tex.clear();
    for (const h of this.homes.values()) {
      const [d, st, f] = h.key.split("-").map(Number);
      const tx = this.towerTex(d, st, f);
      h.sprite.texture = tx.t;
      h.sprite.anchor.set(tx.ax, tx.ay);
    }
    old.forEach((e) => e.t.destroy(true));
    this.glowLayer.alpha = this.pal.glow;
    this.trailG.blendMode = this.pal.day ? "normal" : "add";
    this.trailG.alpha = this.pal.day ? 0.7 : 1;
    this.drawSky();
    this.lights();
  }
  /** Window glow at the foot of every tower (lit towers make a district shine at night). */
  private lights() {
    this.glowLayer.children.filter((c) => c.label === "towers").forEach((c) => c.destroy());
    const g = new Graphics();
    g.label = "towers";
    for (const h of this.homes.values()) g.circle(h.x, h.y - 18, 18).fill({ color: INK[DISTRICTS.findIndex((_, i) => h.key.startsWith(`${i}-`))] ?? WARM, alpha: 0.18 });
    this.glowLayer.addChild(g);
  }

  // ─────────── inscriptions and labels ───────────
  setInscriptionHost(el: HTMLElement | null) {
    this.inscriptionHost = el;
  }
  inscribe(at: { colony: number } | { home: number }, title: string, sub: string, color: string) {
    if (!this.inscriptionHost) return;
    let p: { x: number; y: number } | null = null;
    if ("colony" in at) { const q = colonyScreen(at.colony); p = { x: q.x, y: q.y - 480 }; }
    else { const h = this.homes.get(at.home); if (h) p = { x: h.x, y: h.y - 120 }; }
    if (!p) return;
    const el = document.createElement("div");
    el.className = "inscription";
    el.style.setProperty("--c", color);
    const t = document.createElement("b");
    t.textContent = title;
    const s = document.createElement("span");
    s.textContent = sub;
    el.append(t, s);
    this.inscriptionHost.appendChild(el);
    const busy = this.inscriptions.filter((i) => Math.hypot(i.x - p!.x, i.y - p!.y) < 60).length;
    this.inscriptions.push({ el, x: p.x, y: p.y - busy * 40, start: performance.now(), life: this.reduced ? 2600 : 4200 });
  }
  setLabels(els: (HTMLElement | null)[]) {
    els.forEach((el, i) => { if (this.labels[i]) this.labels[i].el = el; });
  }

  // ─────────── camera ───────────
  private toScreen(x: number, y: number) {
    return { x: this.world.x + x * this.world.scale.x, y: this.world.y + y * this.world.scale.y };
  }
  private toWorld(sx: number, sy: number) {
    return { x: (sx - this.world.x) / this.world.scale.x, y: (sy - this.world.y) / this.world.scale.y };
  }
  private pendingView: [number, number, number] | null = null;
  private starting = false;
  private view(x: number, y: number, s: number, instant = false, dur = 1.4) {
    if (!this.ready && !this.starting) { this.pendingView = [x, y, s]; return; }
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const tx = w / 2 - x * s, ty = h / 2 - y * s;
    if (instant || this.reduced) { this.world.position.set(tx, ty); this.world.scale.set(s); this.fly = null; return; }
    this.fly = { x0: this.world.x, y0: this.world.y, s0: this.world.scale.x, x1: tx, y1: ty, s1: s, start: performance.now(), dur };
  }
  private home(instant = false) {
    // the whole grid: all five districts in view, the Core in the middle of the free area
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const z = this.phone ? Math.min(0.13, w / 3000) : Math.max(0.1, Math.min(0.15, Math.min(w / 11600, h / 7000)));
    const dx = this.phone ? 0 : Math.min(140, w * 0.1);
    this.view(-dx / z, this.phone ? 250 - (h * 0.045) / z : -h * 0.06 / z, z, instant);
  }
  flyHome(instant = false) {
    this.home(instant);
  }
  flyToColony(i: number, instant = false) {
    const p = colonyScreen(i);
    this.view(p.x + (this.phone ? 0 : 260), p.y - (this.phone ? 40 : 60), this.phone ? 0.42 : 0.62, instant);
  }
  flyTo(id: number) {
    const h = this.homes.get(id);
    if (h) this.view(h.x + (this.phone ? 0 : 110), h.y - (this.phone ? -60 : 50), this.phone ? 1 : 1.25);
  }
  getCamera() {
    return { pos: [this.world.x, this.world.y, this.world.scale.x], tgt: [] as number[] };
  }
  setCamera(c: { pos: number[]; tgt: number[] }) {
    this.world.position.set(c.pos[0], c.pos[1]);
    this.world.scale.set(c.pos[2]);
  }
  select(id: number | null) {
    this.selected = id;
    if (id) this.placeSel(id);
    else this.selRing.visible = false;
  }
  private placeSel(id: number) {
    const h = this.homes.get(id);
    if (!h) { this.selRing.visible = false; return; }
    this.selRing.clear().ellipse(h.x, h.y - 6, 54, 27).stroke({ width: 4, color: 0xffffff }).ellipse(h.x, h.y - 6, 64, 32).stroke({ width: 1.5, color: ICE, alpha: 0.7 });
    this.selRing.visible = true;
  }

  private clampZoom(s: number) {
    return Math.max(this.phone ? 0.06 : 0.08, Math.min(2.2, s));
  }
  private zoomAt(sx: number, sy: number, s: number) {
    const before = this.toWorld(sx, sy), ns = this.clampZoom(s);
    this.world.scale.set(ns);
    this.world.position.set(sx - before.x * ns, sy - before.y * ns);
  }

  private bindInput() {
    const c = this.app.canvas;
    const rect = () => c.getBoundingClientRect();
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      const r = rect();
      this.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      this.fly = null;
      if (this.pointers.size === 1) this.drag = { x: e.clientX, y: e.clientY, wx: this.world.x, wy: this.world.y, moved: false };
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.world.scale.x };
        if (this.drag) this.drag.moved = true;
      }
    });
    c.addEventListener("pointermove", (e) => {
      const r = rect();
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, this.pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / this.pinch.d);
        return;
      }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.hypot(dx, dy) > 6) this.drag.moved = true;
      if (this.drag.moved) this.world.position.set(this.drag.wx + dx, this.drag.wy + dy);
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.drag && !this.drag.moved && this.pointers.size === 0) { const r = rect(); this.pick(e.clientX - r.left, e.clientY - r.top); }
      if (this.pointers.size === 0) this.drag = null;
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = rect();
      this.fly = null;
      this.zoomAt(e.clientX - r.left, e.clientY - r.top, this.world.scale.x * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
  }

  private pick(sx: number, sy: number) {
    const p = this.toWorld(sx, sy);
    let best: Home | null = null;
    for (const h of this.homes.values()) {
      const s = h.sprite, w = s.width, hh = s.height;
      const left = h.x - w * s.anchor.x, top = h.y - hh * s.anchor.y;
      if (p.x >= left && p.x <= left + w && p.y >= top && p.y <= h.y + 10) {
        if (!best || h.y > best.y) best = h;
      }
    }
    if (best) { this.select(best.id); this.cb.onSelect(best.id); return; }
    for (let i = 0; i < COLONY_POS.length; i++) {
      const q = colonyScreen(i);
      if (Math.abs(p.x - q.x) < 260 && p.y > q.y - 460 && p.y < q.y + 160) { this.cb.onColony?.(i); return; }
    }
    this.select(null);
    this.cb.onSelect(null);
  }

  // ─────────── loop ───────────
  private tick(dms: number) {
    const dt = Math.min(dms / 1000, 0.05);
    this.t += dt;
    const t = this.t;
    if (this.fly) {
      const f = this.fly, p = Math.min(1, (performance.now() - f.start) / 1000 / f.dur), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.world.position.set(f.x0 + (f.x1 - f.x0) * e, f.y0 + (f.y1 - f.y0) * e);
      this.world.scale.set(f.s0 + (f.s1 - f.s0) * e);
      if (p >= 1) this.fly = null;
    }
    for (const h of this.homes.values()) {
      if (h.rise < 1) { h.rise = Math.min(1, h.rise + dt / 1.1); this.applyHome(h); }
      if (h.bump > 0) { h.bump = Math.max(0, h.bump - dt / 0.6); this.applyHome(h); }
    }
    // light trails racing round the ring roads
    const g = this.trailG.clear();
    for (const tr of this.trails) {
      if (!this.reduced) tr.a += tr.v * dt;
      const seg = 10, col = tr.hot ? WARM : ICE;
      for (let k = 0; k < seg; k++) {
        const a0 = tr.a - Math.sign(tr.v) * tr.len * (k / seg), a1 = tr.a - Math.sign(tr.v) * tr.len * ((k + 1) / seg);
        g.moveTo(Math.cos(a0) * tr.r, (Math.sin(a0) * tr.r) / 2).lineTo(Math.cos(a1) * tr.r, (Math.sin(a1) * tr.r) / 2).stroke({ width: 9 - k * 0.7, color: k === 0 ? 0xffffff : col, alpha: 0.9 - k * 0.08 });
      }
    }
    // beacons breathe; the leader's breathes faster
    this.beacons.forEach((b, i) => { b.alpha = 0.75 + Math.sin(t * (i === this.leader ? 3 : 1.4) + i) * 0.25; });
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const p = Math.min(1, Math.max(0, f.t) / f.life);
      f.step(f.o, p);
      if (f.t >= f.life) { f.o.destroy({ children: true }); this.fx.splice(i, 1); }
    }
    // labels and inscriptions follow their places
    const W = this.host.clientWidth, H = this.host.clientHeight, top = W < 700 ? 230 : 190, zoom = this.world.scale.x;
    for (const l of this.labels) {
      if (!l.el) continue;
      const a = l.at(), s = this.toScreen(a.x, a.y);
      const vis = s.x > -80 && s.x < W + 80 && s.y > top && s.y < H - 40 && zoom < 1;
      l.el.style.opacity = vis ? "1" : "0";
      l.el.style.pointerEvents = vis ? "auto" : "none";
      l.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    const now = performance.now();
    for (let i = this.inscriptions.length - 1; i >= 0; i--) {
      const ins = this.inscriptions[i], p = (now - ins.start) / ins.life;
      if (p >= 1) { ins.el.remove(); this.inscriptions.splice(i, 1); continue; }
      const s = this.toScreen(ins.x, ins.y), rise = this.reduced ? 0 : p * 46;
      ins.el.style.opacity = (p < 0.12 ? p / 0.12 : p > 0.75 ? (1 - p) / 0.25 : 1).toFixed(3);
      ins.el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - rise).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
