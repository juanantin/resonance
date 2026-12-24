// A tower's picture for cards and the build flow: the same drawing as the map and the on-chain
// NFT image (a night sky, the ring roads, the tower in its district's colour, one floor per
// level), made as an SVG data URI so it needs no files.

import { DISTRICTS } from "./config";

export interface PaintingOpts {
  id: number;
  colony: number;
  style: number;
  level: number;
  invites?: number;
  earlyBird?: boolean;
}

const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;

function box(cx: number, by: number, w: number, h: number, ink: string, lit: boolean) {
  const hw = w * 0.866, hh = w * 0.5;
  let s = `<polygon points="${pt(cx, by)} ${pt(cx - hw, by - hh)} ${pt(cx - hw, by - hh - h)} ${pt(cx, by - h)}" fill="#141b2e"/>`;
  s += `<polygon points="${pt(cx, by)} ${pt(cx + hw, by - hh)} ${pt(cx + hw, by - hh - h)} ${pt(cx, by - h)}" fill="#1d2640"/>`;
  s += `<polygon points="${pt(cx, by - h)} ${pt(cx - hw, by - hh - h)} ${pt(cx, by - 2 * hh - h)} ${pt(cx + hw, by - hh - h)}" fill="#e9eef8"/>`;
  for (let k = 8; k < h - 4; k += 8) {
    s += `<line x1="${cx + 2}" y1="${by - k}" x2="${cx + hw - 2}" y2="${by - hh - k}" stroke="${ink}" stroke-width="1.6" opacity="${lit ? 0.9 : 0.35}"/>`;
    s += `<line x1="${cx - 2}" y1="${by - k}" x2="${cx - hw + 2}" y2="${by - hh - k}" stroke="${ink}" stroke-width="1.6" opacity="${lit ? 0.45 : 0.16}"/>`;
  }
  return s;
}

export function paintingSvg(o: PaintingOpts): string {
  const d = DISTRICTS[o.colony] ?? DISTRICTS[0];
  const ink = d.colour;
  const floors = Math.min(14, 2 + Math.max(1, o.level));
  const cx = 100, by = 168;
  let tower = "";
  if (o.style === 0) {
    const h = 26 + floors * 9;
    tower = box(cx, by, 20, h, ink, true) + `<line x1="${cx}" y1="${by - h - 20}" x2="${cx}" y2="${by - h - 44}" stroke="${ink}" stroke-width="2.5"/><circle cx="${cx}" cy="${by - h - 44}" r="3.5" fill="#fff"/>`;
  } else if (o.style === 1) {
    const h = 16 + floors * 6;
    tower = box(cx, by, 38, h, ink, true) + box(cx, by - h - 11, 24, 8 + floors * 2.4, ink, true);
  } else {
    const h = 16 + floors * 7;
    tower = box(cx, by, 30, h, ink, false) + `<ellipse cx="${cx}" cy="${by - h - 15}" rx="22" ry="11" fill="${ink}" opacity=".85"/><ellipse cx="${cx}" cy="${by - h - 20}" rx="16" ry="13" fill="${ink}" opacity=".55" stroke="#fff" stroke-opacity=".7"/>`;
  }
  const beacons = Array.from({ length: Math.min(5, o.invites ?? 0) }, (_, i) => `<circle cx="${22 + i * 12}" cy="186" r="3.5" fill="#ffb36b"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><radialGradient id="s" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#16203a"/><stop offset="1" stop-color="#05070d"/></radialGradient></defs><rect width="200" height="200" fill="url(#s)"/><ellipse cx="100" cy="70" rx="130" ry="30" fill="#3d8bff" opacity=".1"/><ellipse cx="100" cy="168" rx="92" ry="34" fill="none" stroke="#3d8bff" stroke-opacity=".35" stroke-width="2"/><ellipse cx="100" cy="168" rx="62" ry="23" fill="none" stroke="#ff7a3d" stroke-opacity=".45" stroke-width="2"/><ellipse cx="100" cy="168" rx="34" ry="13" fill="${ink}" opacity=".18"/>${tower}${beacons}</svg>`;
}

/** Picture of a tower (or a district's typical tower) as a data URI. */
export function paintingUrl(o: PaintingOpts): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(paintingSvg(o))}`;
}
