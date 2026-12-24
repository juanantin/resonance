import { GAME } from "../lib/config";

// The game's mark: a temple front inside an orbit ring (the ring around Elysium).

export function Rosette({ size = 44 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <ellipse cx="24" cy="25" rx="22" ry="8" fill="none" stroke="currentColor" strokeWidth="1.1" transform="rotate(-16 24 25)" opacity="0.85" />
      <path d="M13 17.5 L24 11 L35 17.5 Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M14 19.5 H34 M16 21 V32 M20.5 21 V32 M27.5 21 V32 M32 21 V32 M13 33.5 H35 M12 36 H36" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="42.5" cy="18.8" r="1.8" fill="currentColor" />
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
