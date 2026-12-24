import { GAME } from "../lib/config";

// The game's mark: the Core's spire rising from three sound-wave ring roads (RESONANCE's own mark).

export function Rosette({ size = 44 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <ellipse cx="24" cy="32" rx="20" ry="7" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
      <ellipse cx="24" cy="32" rx="13" ry="4.6" fill="none" stroke="currentColor" strokeWidth="1.3" opacity="0.8" />
      <ellipse cx="24" cy="32" rx="6.5" ry="2.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M24 32 V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="7" r="2.2" fill="currentColor" />
    </svg>
  );
}

export default function Logo() {
  return (
    <div className="logo" role="img" aria-label={GAME.name}>
      <Rosette />
      <span className="logo-word">
        <span className="logo-name">{GAME.name}</span>
        <span className="logo-kicker">{GAME.tagline}</span>
      </span>
    </div>
  );
}
