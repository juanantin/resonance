// The painted world: ELYSION as an isometric map of painted sprites (PixiJS), brought to life.
// Every home on chain stands on its own plot (nearest its colony's landmark first, like the NFT's
// plot number), drawn with its style's painting; its level sets its size (compact, then grand,
// growing a little with every level). Trees sway, citizens walk the avenues, clouds and egrets
// drift past, water glints, the supply airship flies in when the ring buys. Nothing here decides
// game state: it only draws what the store holds. Same public API as the old 3D RingScene.

import { AnimatedSprite, Application, Assets, ColorMatrixFilter, Container, Graphics, Sprite, Texture, TilingSprite } from "pixi.js";
import { levelForUsd } from "./config";
import type { Building } from "./store";

export type Theme = "light" | "dark";
export interface RingCallbacks {
  onSelect: (id: number | null) => void;
  onColony?: (colony: number | null) => void;
}

type Meta = { file: string; w: number; h: number; ax: number; ay: number };
const BASE = "/world/";
const COLONY_KEY = ["helio", "astro", "nea", "kalli", "thal"];
const STYLE_KEY = ["villa", "tower", "temple"];

// ─────────── layout (flat ground units; one plot = P) ───────────
const P = 112;
const K = Math.SQRT1_2;
/** Flat ground point → isometric screen point (world container space). */
const iso = (fx: number, fy: number) => ({ x: (fx - fy) * K, y: (fx + fy) * K * 0.5 });
const AKRO = { x: 0, y: 0 };
const SPREAD = 1.12;
/** Colony centres in plots (index = contract colony id), arranged around the Akropolis. */
export const COLONY_POS: [number, number][] = ([
  [-23.3, -2.1], // Heliopolis (upper left on screen)
  [-2.1, -23.3], // Astropolis (upper right)
  [21.2, -9.9], // Neapolis (right)
  [-9.9, 21.2], // Kallipolis (left)
  [18.4, 18.4], // Thalassa (bottom)
] as [number, number][]).map(([x, y]) => [x * SPREAD, y * SPREAD] as [number, number]);
const LANDMARK_CLEAR = 3.4;
/** Homes sit in blocks of 3 × 3 with a garden lane around each block (every fourth row is lane). */
const BLOCK = 4;
/** A green belt between neighbouring colonies, so each reads as its own town. */
const BELT = 4;
const GRID = 62;
/** Is (x, y), in plots relative to its colony's centre, a garden lane rather than a plot? */
const isLane = (x: number, y: number, c: number) => {
  const m = (v: number) => ((v % BLOCK) + BLOCK) % BLOCK;
  return m(x - Math.round(COLONY_POS[c][0])) === 0 || m(y - Math.round(COLONY_POS[c][1])) === 0;
};
/** Nearest colony to a ground point and how far inside its own territory the point is. */
function territory(x: number, y: number) {
  let best = 0, d1 = Infinity, d2 = Infinity;
  COLONY_POS.forEach(([cx, cy], i) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
  });
  return { c: best, d: d1, margin: d2 - d1 };
} // plots kept free around each landmark
const AKRO_CLEAR = 4.6;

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

/** Plots of each colony in plot units, nearest the landmark first. Deterministic. */
const PLOTS: [number, number][][] = (() => {
  const out: [number, number][][] = COLONY_POS.map(() => []);
  const cells: { x: number; y: number; c: number; d: number }[] = [];
  const j = rng(77);
  for (let x = -GRID; x <= GRID; x++) {
    for (let y = -GRID; y <= GRID; y++) {
      if (Math.hypot(x, y) < AKRO_CLEAR + 1.5) continue;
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

/** Home size: compact up to level 2, grand from level 3, growing a little with each level. */
function homeLook(level: number) {
  const tier = level <= 2 ? "s" : "l";
  const grow = tier === "s" ? 1 + (level - 1) * 0.07 : 1 + Math.min(8, level - 3) * 0.045;
  return { tier, grow };
}

interface Home { id: number; sprite: Sprite; x: number; y: number; level: number; key: string; rise: number; bump: number; mine: boolean }

export class RingScene {
  private app!: Application;
  private host!: HTMLElement;
  private alive = true;
  private ready = false;
  private reduced = false;
  private phone = false;
  private meta: Record<string, Meta> = {};
  private tex: Record<string, Texture> = {};
  private world = new Container();
  private ground = new Container();
  private objects = new Container();
  private sky = new Container();
  private fxLayer = new Container();
  private glowLayer = new Container();
  private backdrop: Sprite | null = null;
  private backdropTop = 0;
  private homes = new Map<number, Home>();
  private trees: { s: Sprite; phase: number; amp: number }[] = [];
  private fillTrees: Sprite[] = [];
  private walkers: { s: AnimatedSprite; a: { x: number; y: number }; b: { x: number; y: number }; t: number; v: number }[] = [];
  private clouds: { s: Sprite; sh: Sprite; v: number }[] = [];
  private birds: { g: Graphics; x: number; y: number; v: number; ph: number }[] = [];
  private fx: { o: Container; t: number; life: number; step: (o: Container, p: number) => void }[] = [];
  private ship: { s: Sprite; t: number; from: { x: number; y: number }; to: { x: number; y: number }; done: () => void } | null = null;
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
  private theme: Theme = "light";
  private night = new ColorMatrixFilter();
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
    this.labels = [{ el: null, at: () => ({ x: 0, y: -330 }) }, ...COLONY_POS.map((_, i) => ({ el: null, at: () => { const p = colonyScreen(i); return { x: p.x, y: p.y - 230 }; } }))];
    this.start().catch((e) => console.error("world failed to start", e));
    return true;
  }

  private async start() {
    const app = (this.app = new Application());
    await app.init({ resizeTo: this.host, backgroundAlpha: 0, antialias: true, resolution: Math.min(devicePixelRatio, this.phone ? 1.5 : 2), autoDensity: true, preference: "webgl" });
    if (!this.alive) { app.destroy(true); return; }
    this.host.appendChild(app.canvas);
    app.canvas.style.touchAction = "none";
    this.meta = await (await fetch(BASE + "manifest.json")).json();
    const names = Object.keys(this.meta);
    const loaded = await Promise.all(names.map((n) => Assets.load<Texture>(BASE + this.meta[n].file).catch(() => null)));
    names.forEach((n, i) => { if (loaded[i]) this.tex[n] = loaded[i]!; });
    if (!this.alive) return;

    app.stage.addChild(this.world);
    // the ring rising into space beyond the colonies, fading into the land below
    if (this.tex.backdrop) {
      this.backdrop = new Sprite(this.tex.backdrop);
      app.stage.addChild(this.backdrop);
    }
    this.world.addChild(this.ground, this.mineRings, this.selRing, this.leaderGlow, this.objects, this.glowLayer, this.fxLayer, this.sky);
    this.objects.sortableChildren = true;
    this.glowLayer.blendMode = "add";
    this.buildGround();
    this.buildLandmarks();
    this.buildNature();
    this.buildLife();
    this.setTheme(this.theme);
    this.starting = true;
    this.home(true);
    this.starting = false;
    this.bindInput();
    app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    if (this.pendingView) { const [x, y, s] = this.pendingView; this.pendingView = null; this.view(x, y, s, true); }
    if (this.pending) { const p = this.pending; this.pending = null; this.sync(p.b, false, p.me); }
    app.renderer.on("resize", () => this.layoutBackdrop());
    this.layoutBackdrop();
  }

  destroy() {
    this.alive = false;
    if (this.ready) {
      this.app.destroy(true, { children: true });
    }
    this.inscriptions.forEach((i) => i.el.remove());
  }

  // ─────────── building the world ───────────
  private spr(name: string, scale = 0.5) {
    const m = this.meta[name], t = this.tex[name];
    if (!m || !t) return null;
    const s = new Sprite(t);
    s.anchor.set(m.ax / m.w, m.ay / m.h);
    s.scale.set(scale);
    return s;
  }

  private buildGround() {
    // the land: a great diamond of lawn in the ring's flat plane
    const flat = new Container();
    flat.rotation = Math.PI / 4;
    const tilt = new Container();
    tilt.scale.y = 0.5;
    tilt.addChild(flat);
    this.ground.addChild(tilt);
    const R = (GRID + 40) * P;
    if (this.tex["tex-lawn"]) {
      const lawn = new TilingSprite({ texture: this.tex["tex-lawn"], width: R * 2, height: R * 2 });
      lawn.position.set(-R, -R);
      lawn.tileScale.set(2.4);
      const soft = new ColorMatrixFilter();
      soft.saturate(-0.42, false);
      soft.brightness(0.98, true);
      lawn.filters = [soft];
      lawn.tint = 0xe2ead2;
      lawn.alpha = 0.2;
      flat.addChild(lawn);
    }
    flat.addChildAt(new Graphics().rect(-R, -R, R * 2, R * 2).fill(0x8aa56c), 0);
    // soft edge: the land fades into the haze at its rim
    const edge = new Graphics();
    for (let i = 0; i < 14; i++) edge.rect(-R + i * 40, -R + i * 40, (R - i * 40) * 2, (R - i * 40) * 2).stroke({ width: 40, color: 0xd9dde0, alpha: 0.07 * (14 - i) / 14 });
    flat.addChild(edge);
    // avenues: paved processional ways from the Akropolis to each colony
    const path = this.tex["tex-path"];
    for (const [cx, cy] of COLONY_POS) {
      const len = Math.hypot(cx, cy) * P, ang = Math.atan2(cy, cx);
      const w = 0.9 * P;
      if (path) {
        const a = new TilingSprite({ texture: path, width: len, height: w });
        a.tileScale.set(0.35);
        a.anchor.set(0, 0.5);
        a.rotation = ang;
        flat.addChild(a);
      } else {
        const g = new Graphics().moveTo(0, 0).lineTo(cx * P, cy * P).stroke({ width: w, color: 0xe9e4d6 });
        flat.addChild(g);
      }
      const rim = new Graphics().moveTo(0, 0).lineTo(cx * P, cy * P).stroke({ width: w + 10, color: 0xf4f1ea, alpha: 0.35 });
      flat.addChildAt(rim, flat.children.length - 1);
    }
    // marble plazas around the landmarks and the Akropolis
    const plaza = new Graphics();
    plaza.circle(0, 0, AKRO_CLEAR * P * 0.92).fill({ color: 0xeeeae0, alpha: 0.9 }).stroke({ width: 8, color: 0xffffff, alpha: 0.6 });
    for (const [cx, cy] of COLONY_POS) plaza.circle(cx * P, cy * P, (LANDMARK_CLEAR - 0.6) * P).fill({ color: 0xeeeae0, alpha: 0.85 }).stroke({ width: 6, color: 0xffffff, alpha: 0.5 });
    flat.addChild(plaza);
  }

  private add(s: Sprite, x: number, y: number) {
    s.position.set(x, y);
    s.zIndex = y;
    this.objects.addChild(s);
    return s;
  }

  private buildLandmarks() {
    const akro = this.spr("lm-akro", 0.7);
    if (akro) this.add(akro, 0, 120);
    COLONY_KEY.forEach((k, i) => {
      const s = this.spr("lm-" + k, 0.78);
      const p = colonyScreen(i);
      if (s) this.add(s, p.x, p.y + 90);
    });
  }

  private treeNames() {
    return Object.keys(this.meta).filter((n) => n.startsWith("tree-"));
  }

  private buildNature() {
    const names = this.treeNames();
    if (!names.length) return;
    const r = rng(9);
    const plant = (x: number, y: number, scale: number) => {
      const s = this.spr(names[Math.floor(r() * names.length)], scale);
      if (!s) return;
      this.add(s, x, y);
      this.trees.push({ s, phase: r() * 6.28, amp: 0.015 + r() * 0.02 });
    };
    // cypress and olive rows along the avenues
    for (const [cx, cy] of COLONY_POS) {
      const n = Math.floor(Math.hypot(cx, cy) / 1.6);
      for (let i = 2; i < n - 1; i++) {
        const t = i / n, px = cx * t, py = cy * t, nx = -cy / Math.hypot(cx, cy), ny = cx / Math.hypot(cx, cy);
        for (const side of [-1, 1]) { const p = iso((px + nx * side * 0.75) * P, (py + ny * side * 0.75) * P); plant(p.x, p.y, 0.32); }
      }
    }
    // groves on the outskirts and between the colonies
    for (let i = 0; i < (this.phone ? 380 : 900); i++) {
      const a = r() * Math.PI * 2, d = 7 + r() * (GRID - 4), fx = Math.cos(a) * d, fy = Math.sin(a) * d;
      const t = territory(fx, fy);
      // groves fill the green belts between colonies and the land beyond the built towns
      if (t.margin > BELT - 0.6 && t.d < 26) continue;
      if (COLONY_POS.some(([cx, cy]) => segDist(fx, fy, 0, 0, cx, cy) < 1.6)) continue;
      const p = iso(fx * P, fy * P);
      plant(p.x, p.y, 0.3 + r() * 0.18);
    }
  }

  private buildLife() {
    // citizens walking the avenues
    const frames = Object.keys(this.meta).filter((n) => n.startsWith("walker-")).sort((a, b) => +a.split("-")[1] - +b.split("-")[1]).map((n) => this.tex[n]).filter(Boolean);
    if (frames.length >= 2) {
      const r = rng(3);
      for (let i = 0; i < (this.phone ? 16 : 34); i++) {
        const c = i % COLONY_POS.length, out = r() < 0.5;
        const [cx, cy] = COLONY_POS[c], side = (r() - 0.5) * 0.5;
        const nx = -cy / Math.hypot(cx, cy), ny = cx / Math.hypot(cx, cy);
        const A = iso((nx * side) * P + cx * P * 0.12, (ny * side) * P + cy * P * 0.12), B = iso((cx * 0.82 + nx * side) * P, (cy * 0.82 + ny * side) * P);
        const s = new AnimatedSprite(frames);
        s.anchor.set(0.5, 0.95);
        s.scale.set(0.26);
        s.animationSpeed = 0.14;
        if (!this.reduced) s.play();
        this.objects.addChild(s);
        this.walkers.push({ s, a: out ? A : B, b: out ? B : A, t: r(), v: 0.012 + r() * 0.01 });
      }
    }
    // clouds drifting high, with their shadows on the land
    const cl = Object.keys(this.meta).filter((n) => n.startsWith("cloud-"));
    const r = rng(5);
    for (let i = 0; i < (this.phone ? 5 : 9) && cl.length; i++) {
      const n = cl[i % cl.length];
      const sh = this.spr(n, 0.9)!, s = this.spr(n, 0.9)!;
      sh.tint = 0x1e2a1a; sh.alpha = 0.12; sh.anchor.set(0.5);
      s.alpha = 0.92; s.anchor.set(0.5);
      const x = (r() - 0.5) * 7000, y = (r() - 0.5) * 3400;
      sh.position.set(x + 160, y + 520);
      s.position.set(x, y);
      this.ground.addChild(sh);
      this.sky.addChild(s);
      this.clouds.push({ s, sh, v: 8 + r() * 10 });
    }
    // egrets crossing the sky
    for (let i = 0; i < 7; i++) {
      const g = new Graphics();
      this.sky.addChild(g);
      this.birds.push({ g, x: -2600 - i * 90, y: -900 + (i % 3) * 40 + i * 12, v: 70 + (i % 2) * 8, ph: i });
    }
    this.selRing.visible = false;
  }

  // ─────────── homes ───────────
  /** Draw every building the store holds. New homes rise; homes that gained a level grow. */
  sync(buildings: Building[], animate: boolean, me = this.me) {
    if (!this.ready) { this.pending = { b: buildings, animate, me }; return; }
    this.me = me;
    const seen = new Set<number>();
    for (const b of buildings) {
      seen.add(b.id);
      const level = levelForUsd(b.claimedUsd);
      const { tier } = homeLook(level);
      const key = `home-${COLONY_KEY[b.district]}-${STYLE_KEY[b.style]}-${tier}`;
      const mine = !!me && b.owner.toLowerCase() === me.toLowerCase();
      let h = this.homes.get(b.id);
      if (h && h.key !== key) { h.sprite.texture = this.tex[key] ?? h.sprite.texture; this.anchorTo(h.sprite, key); h.key = key; }
      if (!h) {
        const s = this.spr(key, 0.5) ?? this.spr(`home-${COLONY_KEY[b.district]}-villa-s`, 0.5);
        if (!s) continue;
        const p = plotScreen(b.district, b.plot);
        h = { id: b.id, sprite: s, x: p.x, y: p.y, level, key, rise: animate && !this.reduced ? 0 : 1, bump: 0, mine };
        this.add(s, p.x, p.y);
        this.homes.set(b.id, h);
        if (animate && !this.reduced) this.dust(p.x, p.y);
      } else if (level > h.level && animate && !this.reduced) {
        h.bump = 1;
        this.sparkle(h.x, h.y - 70, 0xfff2c8, 22);
      }
      h.level = level;
      h.mine = mine;
      this.applyHome(h);
    }
    for (const [id, h] of this.homes) if (!seen.has(id)) { h.sprite.destroy(); this.homes.delete(id); }
    this.refreshFill(buildings);
    this.drawMine();
    if (this.theme === "dark") this.lights(true);
    if (this.selected) this.placeSel(this.selected);
  }

  private anchorTo(s: Sprite, key: string) {
    const m = this.meta[key];
    if (m) s.anchor.set(m.ax / m.w, m.ay / m.h);
  }

  private applyHome(h: Home) {
    const { grow } = homeLook(h.level);
    const e = h.rise < 1 ? 1 - Math.pow(1 - h.rise, 3) : 1;
    const b = h.bump > 0 ? 1 + Math.sin(h.bump * Math.PI) * 0.08 : 1;
    h.sprite.scale.set(0.5 * grow * (0.6 + 0.4 * e), 0.5 * grow * e * b);
    h.sprite.alpha = Math.min(1, 0.3 + e);
  }

  /** Free plots near each colony's edge get young trees, so a colony always looks finished. */
  private refreshFill(buildings: Building[]) {
    this.fillTrees.forEach((s) => s.destroy());
    this.fillTrees = [];
    const names = this.treeNames();
    if (!names.length) return;
    const count = COLONY_POS.map(() => 0);
    for (const b of buildings) count[b.district] = Math.max(count[b.district], b.plot + 1);
    const r = rng(41);
    // garden lanes inside the built town: an olive or cypress at every other lane crossing
    COLONY_POS.forEach(([cx, cy], c) => {
      if (!count[c]) return;
      const [ex, ey] = plotAt(c, count[c] - 1), reach = Math.hypot(ex - cx, ey - cy) + 0.5;
      const ox = Math.round(cx), oy = Math.round(cy);
      for (let x = -Math.ceil(reach); x <= reach; x += BLOCK) for (let y = -Math.ceil(reach); y <= reach; y += BLOCK) {
        const gx = ox + Math.round(x / BLOCK) * BLOCK, gy = oy + Math.round(y / BLOCK) * BLOCK;
        if (Math.hypot(gx - cx, gy - cy) > reach || Math.hypot(gx - cx, gy - cy) < LANDMARK_CLEAR) continue;
        const t = territory(gx, gy);
        if (t.c !== c || t.margin < BELT || ((gx + gy) / BLOCK) % 2) continue;
        const q = iso(gx * P, gy * P), s = this.spr(names[Math.floor(r() * names.length)], 0.26 + r() * 0.06);
        if (!s) continue;
        this.add(s, q.x, q.y);
        this.fillTrees.push(s);
      }
    });
    COLONY_POS.forEach((_, c) => {
      for (let p = count[c]; p < count[c] + 40; p += 3) {
        const q = plotScreen(c, p), s = this.spr(names[Math.floor(r() * names.length)], 0.28 + r() * 0.08);
        if (!s) continue;
        this.add(s, q.x, q.y);
        this.fillTrees.push(s);
      }
    });
  }

  private drawMine() {
    const g = this.mineRings.clear();
    for (const h of this.homes.values()) if (h.mine) g.ellipse(h.x, h.y - 6, 48, 24).stroke({ width: 3, color: 0xf0d79c, alpha: 0.9 });
  }

  reset() {
    this.select(null);
    this.home(true);
  }

  // ─────────── effects ───────────
  private dust(x: number, y: number) {
    const g = new Graphics();
    for (let i = 0; i < 10; i++) g.circle((Math.random() - 0.5) * 70, (Math.random() - 0.5) * 20, 10 + Math.random() * 14).fill({ color: 0xf5f1e6, alpha: 0.55 });
    g.position.set(x, y - 10);
    this.fxLayer.addChild(g);
    this.fx.push({ o: g, t: 0, life: 1.4, step: (o, p) => { o.scale.set(1 + p * 1.2); o.alpha = 1 - p; o.y = y - 10 - p * 20; } });
  }

  private sparkle(x: number, y: number, color: number, n: number) {
    if (this.reduced) return;
    const c = new Container();
    const parts: { g: Graphics; vx: number; vy: number }[] = [];
    for (let i = 0; i < n; i++) {
      const g = new Graphics().star(0, 0, 4, 5, 2).fill(color);
      c.addChild(g);
      parts.push({ g, vx: (Math.random() - 0.5) * 160, vy: -40 - Math.random() * 140 });
    }
    c.position.set(x, y);
    this.fxLayer.addChild(c);
    this.fx.push({ o: c, t: 0, life: 1.6, step: (o, p) => { parts.forEach((q) => { q.g.position.set(q.vx * p, q.vy * p + 120 * p * p); q.g.rotation = p * 6; }); o.alpha = 1 - p; } });
  }

  private pulse(c: number) {
    const p = colonyScreen(c);
    const g = new Graphics();
    g.position.set(p.x, p.y);
    this.fxLayer.addChild(g);
    this.fx.push({ o: g, t: 0, life: 2.2, step: (o, q) => { (o as Graphics).clear().ellipse(0, 0, 80 + q * 520, 40 + q * 260).stroke({ width: 6 * (1 - q) + 1, color: 0xfff1cf, alpha: 0.9 * (1 - q) }); } });
    this.sparkle(p.x, p.y - 140, 0xfff1cf, 40);
  }

  /** A purchase: the supply airship flies to the first colony; light pulses on every colony that got the token. */
  celebrate(colonies: number[]) {
    if (!this.ready || !colonies.length) return;
    if (this.reduced || !this.tex.airship || this.ship) { colonies.forEach((c) => this.pulse(c)); return; }
    const to = colonyScreen(colonies[0]);
    const s = this.spr("airship", 0.5)!;
    s.anchor.set(0.5);
    this.sky.addChild(s);
    this.ship = { s, t: 0, from: { x: to.x - 2600, y: to.y - 1500 }, to: { x: to.x + 40, y: to.y - 260 }, done: () => colonies.forEach((c) => this.pulse(c)) };
  }

  burstAt(id: number) {
    const h = this.homes.get(id);
    if (h) this.sparkle(h.x, h.y - 80, 0xffd58a, 26);
  }

  setLeader(c: number) {
    this.leader = c;
    this.drawLeader();
  }
  private drawLeader() {
    const g = this.leaderGlow.clear();
    if (this.leader < 0) return;
    const p = colonyScreen(this.leader);
    g.ellipse(p.x, p.y, LANDMARK_CLEAR * P * 0.95, LANDMARK_CLEAR * P * 0.48).stroke({ width: 5, color: 0xf0d79c, alpha: 0.75 });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    if (!this.ready && !this.app) return;
    const m = this.night;
    m.reset();
    if (theme === "dark") {
      m.brightness(0.66, false);
      m.tint(0x8fa2d6, true);
      this.world.filters = [m];
      if (this.backdrop) { this.backdrop.filters = [m]; }
    } else {
      this.world.filters = [];
      if (this.backdrop) this.backdrop.filters = [];
    }
    this.lights(theme === "dark");
  }
  private lights(on: boolean) {
    this.glowLayer.removeChildren().forEach((c) => c.destroy());
    if (!on) return;
    const g = new Graphics();
    for (const h of this.homes.values()) g.circle(h.x, h.y - 40, 26).fill({ color: 0xffc46b, alpha: 0.35 });
    COLONY_POS.forEach((_, i) => { const p = colonyScreen(i); g.circle(p.x, p.y - 80, 120).fill({ color: 0xffd99a, alpha: 0.18 }); });
    g.circle(0, -60, 240).fill({ color: 0xffe2b0, alpha: 0.2 });
    this.glowLayer.addChild(g);
  }

  // ─────────── inscriptions and labels ───────────
  setInscriptionHost(el: HTMLElement | null) {
    this.inscriptionHost = el;
  }
  inscribe(at: { colony: number } | { home: number }, title: string, sub: string, color: string) {
    if (!this.inscriptionHost) return;
    let p: { x: number; y: number } | null = null;
    if ("colony" in at) { const q = colonyScreen(at.colony); p = { x: q.x, y: q.y - 200 }; }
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
    // the whole ring: all five towns in view, the Akropolis in the middle of the free area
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
    this.selRing.clear().ellipse(h.x, h.y - 6, 62, 31).stroke({ width: 4, color: 0xfff1cf }).ellipse(h.x, h.y - 6, 72, 36).stroke({ width: 1.5, color: 0xfff1cf, alpha: 0.6 });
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
      if (p.x >= left + w * 0.12 && p.x <= left + w * 0.88 && p.y >= top + hh * 0.08 && p.y <= h.y + 10) {
        if (!best || h.y > best.y) best = h;
      }
    }
    if (best) { this.select(best.id); this.cb.onSelect(best.id); return; }
    for (let i = 0; i < COLONY_POS.length; i++) {
      const q = colonyScreen(i);
      if (Math.abs(p.x - q.x) < 260 && p.y > q.y - 420 && p.y < q.y + 160) { this.cb.onColony?.(i); return; }
    }
    this.select(null);
    this.cb.onSelect(null);
  }

  private layoutBackdrop() {
    if (!this.backdrop) return;
    const w = this.host.clientWidth, h = this.host.clientHeight, b = this.backdrop;
    const s = Math.max(w / b.texture.width, (h * 0.42) / b.texture.height);
    b.scale.set(s);
    // keep the sky band shallow so it never covers the far towns
    this.backdropTop = Math.min(0, h * 0.37 - b.texture.height * 0.69 * s); // 0.69: where the baked fade ends
    b.position.set((w - b.texture.width * s) / 2, this.backdropTop);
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
    // the backdrop drifts slightly with the camera (parallax)
    if (this.backdrop) {
      // visible when looking at the whole ring, gone when close to the ground
      const z = this.world.scale.x;
      this.backdrop.alpha = Math.max(0, Math.min(1, (0.4 - z) / 0.2));
      this.backdrop.y = this.backdropTop + Math.max(-140, Math.min(0, (this.world.y - this.host.clientHeight / 2) * 0.05)) - (1 - this.backdrop.alpha) * 60;
    }
    for (const h of this.homes.values()) {
      if (h.rise < 1) { h.rise = Math.min(1, h.rise + dt / 1.1); this.applyHome(h); }
      if (h.bump > 0) { h.bump = Math.max(0, h.bump - dt / 0.6); this.applyHome(h); }
    }
    if (!this.reduced) {
      for (const tr of this.trees) tr.s.skew.x = Math.sin(t * 1.3 + tr.phase) * tr.amp;
      for (const w of this.walkers) {
        w.t += w.v * dt;
        if (w.t >= 1) { w.t = 0; const a = w.a; w.a = w.b; w.b = a; }
        const x = w.a.x + (w.b.x - w.a.x) * w.t, y = w.a.y + (w.b.y - w.a.y) * w.t;
        w.s.position.set(x, y);
        w.s.zIndex = y;
        w.s.scale.x = (w.b.x < w.a.x ? -1 : 1) * Math.abs(w.s.scale.y);
      }
      for (const c of this.clouds) {
        c.s.x += c.v * dt; c.sh.x += c.v * dt;
        if (c.s.x > 4200) { c.s.x -= 8400; c.sh.x -= 8400; }
      }
      for (const b of this.birds) {
        b.x += b.v * dt;
        if (b.x > 3200) b.x = -3200;
        const f = Math.sin(t * 7 + b.ph) * 7;
        b.g.clear().moveTo(-12, f).quadraticCurveTo(-5, -3, 0, 0).quadraticCurveTo(5, -3, 12, f).stroke({ width: 2.2, color: 0xffffff, alpha: 0.9 });
        b.g.position.set(b.x, b.y + Math.sin(t * 0.6 + b.ph) * 14);
      }
    }
    if (this.ship) {
      const sh = this.ship;
      sh.t += dt / 5;
      const u = Math.min(1, sh.t), e = 1 - Math.pow(1 - u, 2.4);
      sh.s.position.set(sh.from.x + (sh.to.x - sh.from.x) * e, sh.from.y + (sh.to.y - sh.from.y) * e + Math.sin(t * 2) * 6);
      if (u >= 1) {
        sh.done();
        const s = sh.s;
        this.ship = null;
        this.fx.push({ o: s, t: 0, life: 3, step: (o, p) => { o.x += 260 * dt * (1 + p * 3); o.y -= 120 * dt * (1 + p * 3); o.alpha = 1 - p; } });
      }
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const p = Math.min(1, f.t / f.life);
      f.step(f.o, p);
      if (p >= 1) { f.o.destroy({ children: true }); this.fx.splice(i, 1); }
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
