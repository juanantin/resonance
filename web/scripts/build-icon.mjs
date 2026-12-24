// Generates RESONANCE's app icon (app/icon.svg): the site's mark, a temple front inside the orbit
// ring around Elysium, in marble and muted gold on deep space blue.
// PNGs (public/icon-192.png, icon-512.png, app/apple-icon.png) are rendered from it with Playwright.
import { writeFileSync } from "node:fs";

const DEEP = "#14252d", MARBLE = "#e7e5dc", GOLD = "#c5b28a";
const cols = [0, 1, 2, 3, 4, 5].map((i) => `<rect x="${166 + i * 34}" y="252" width="14" height="118" rx="2" fill="${MARBLE}"/>`).join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><radialGradient id="g" cx=".5" cy=".38" r=".7"><stop offset="0" stop-color="#2a4552"/><stop offset="1" stop-color="${DEEP}"/></radialGradient></defs>
<rect width="512" height="512" fill="url(#g)"/>
<ellipse cx="256" cy="282" rx="214" ry="74" fill="none" stroke="${GOLD}" stroke-width="7" transform="rotate(-16 256 282)" opacity="0.9"/>
<path d="M146 226 L256 160 L366 226 Z" fill="${MARBLE}"/>
<rect x="150" y="232" width="212" height="14" rx="2" fill="${MARBLE}"/>
${cols}
<rect x="140" y="374" width="232" height="14" rx="2" fill="${MARBLE}"/>
<rect x="128" y="392" width="256" height="14" rx="2" fill="${MARBLE}"/>
<circle cx="452" cy="216" r="15" fill="${GOLD}"/>
</svg>
`;
writeFileSync(new URL("../app/icon.svg", import.meta.url), svg);
console.log("app/icon.svg written");
