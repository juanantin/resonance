"use client";

import { ink } from "../lib/theme";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import MapView from "./MapView";
import Providers from "./Providers";
import TestLab from "./TestLab";
import WalletButton from "./WalletButton";
import ThemeToggle from "./ThemeToggle";
import { useTheme } from "../lib/theme";
import { chainError, connectCity, isLiveCity, savedCity } from "../lib/chain";
import { formatCountdown } from "../lib/romeTime";
import { Rosette } from "./Logo";
import Icon from "./Icons";
import { FeedPanel, FeedTab } from "./Feed";
import Guide from "./Guide";
import WhitePaper from "./WhitePaper";
import { BuildTab, MyPalazzoTab, RankingsTab, SindacoTab, TreasuryTab } from "./Panels";
import { DistrictId } from "../lib/config";
import { DISTRICTS, GAME, LIVE, MAX_BUILDINGS, LAUNCHPAD, PRELAUNCH, TICKER } from "../lib/config";
import { getCity, onCityEvent, setLive, setMode, settleIfDue, tick, ui, useCity } from "../lib/store";

const TABS = [
  { key: "mine", label: "My Towers", title: "My Towers", icon: "home" },
  { key: "feed", label: "Live", title: "Live wire", icon: "eye" },
  { key: "build", label: "Build", title: "Build a Tower", icon: "plus" },
  { key: "rank", label: "The Race", title: "The Race", icon: "laurel" },
  { key: "treasury", label: "Treasury", title: "The Treasury", icon: "coins" },
  { key: "paper", label: "Manifesto", title: "Manifesto", icon: "laws" },
  { key: "sindaco", label: "The Core", title: "The Core", icon: "temple" },
] as const;
type TabKey = (typeof TABS)[number]["key"];


const compact = (n: number) =>
  n.toLocaleString("en-US", { notation: n >= 100_000 ? "compact" : "standard", maximumFractionDigits: n >= 100_000 ? 1 : 2 });

export default function App() {
  return (
    <Providers>
      <Game />
    </Providers>
  );
}

/** Keeps the store in step with the wallet and the loaded test city. */
function ChainSync() {
  const city = useCity();
  const { address } = useAccount();
  useEffect(() => {
    if (city.mode !== "testnet") {
      connectCity(null, null);
      return;
    }
    connectCity(savedCity(), address ?? null).catch(() => {});
  }, [city.mode, address]);
  return null;
}

function Game() {
  const city = useCity();
  useTheme(); // re-render every panel when the theme changes (city and token inks)
  const [tab, setTab] = useState<TabKey | null>(null);
  const [lab, setLab] = useState(false);
  // Triple click / tap detection on the mode chip (counted by hand so touch screens work too).
  // Times come from the event itself (when the finger touched), so a busy frame cannot
  // stretch the gaps; the single-click action waits until the tapping stops.
  const taps = useRef<number[]>([]);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onModeChipClick = (e: React.MouseEvent) => {
    const now = e.timeStamp;
    taps.current = [...taps.current.filter((t) => now - t < 1500), now];
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    if (taps.current.length >= 3) {
      taps.current = [];
      setLab(true);
      return;
    }
    // Single click: pause / resume the sample activity (preview only).
    pending.current = setTimeout(() => {
      pending.current = null;
      if (getCity().mode === "preview") setLive(!getCity().live);
    }, 450);
  };
  const [copied, setCopied] = useState(false);

  // "Show on the ring" (and tapping a home in a list) flies the camera there: close the panel so
  // the move and the home are visible.
  useEffect(() => onCityEvent((e) => { if (e.type === "focus") setTab(null); }), []);
  // "Found a home here" on a colony card opens Found with that colony chosen.
  useEffect(() => {
    const open = (e: Event) => { ui.foundColony = (e as CustomEvent<number>).detail as DistrictId; setTab("build"); };
    const mine = () => setTab("mine");
    window.addEventListener("resonance:found", open);
    window.addEventListener("resonance:mine", mine);
    return () => { window.removeEventListener("resonance:found", open); window.removeEventListener("resonance:mine", mine); };
  }, []);

  useEffect(() => {
    // After launch the real city loads by default; a shared test-city link (?city=0x…) opens that one.
    if (LIVE.vault || new URLSearchParams(window.location.search).get("city")) setMode("testnet");
    const a = setInterval(tick, 3200);
    const b = setInterval(() => settleIfDue(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  ui.panelOpen = tab !== null;
  // The real city (after launch), also while it is still loading.
  const liveCity = city.chain ? isLiveCity(city.chain.vault) : !!LIVE.vault && typeof window !== "undefined" && !new URLSearchParams(window.location.search).get("city");
  // The colony leading this week's Games (most new homes; none on a tie).
  const top = Math.max(0, ...city.newBuilds);
  const leader = top > 0 && city.newBuilds.filter((n) => n === top).length === 1 ? DISTRICTS[city.newBuilds.indexOf(top)] : null;
  const current = TABS.find((t) => t.key === tab);

  return (
    <main className={`app${tab ? " paging" : ""}`}>
      <ChainSync />
      <MapView />

      {/* Top left: who we are, the contract chips and the ring's numbers. */}
      <header className="hud-top">
        <div className="brand">
          <span className="brand-emblem"><Rosette size={40} /></span>
          <span className="brand-word">
            <span className="brand-name">{GAME.name}</span>
            <span className="brand-tag">{GAME.tagline} · on {LAUNCHPAD.name}</span>
          </span>
        </div>
        <div className="chips">
          <span className="chip-pair">
            <span className="chip gold">{TICKER}</span>
            <button
              className="chip"
              onClick={() => {
                if (LIVE.resonance) navigator.clipboard?.writeText(LIVE.resonance).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
            >
              CA: {LIVE.resonance ? (copied ? "copied" : `${LIVE.resonance.slice(0, 4)}…${LIVE.resonance.slice(-4)}`) : copied ? "at launch" : "soon"}
            </button>
          </span>
          <span className="chip-pair">
            <a className="chip" href={LAUNCHPAD.url} target="_blank" rel="noreferrer">{LAUNCHPAD.name} <Icon name="ext" size={13} /></a>
            <a className="chip" href="https://sonicscan.org" target="_blank" rel="noreferrer">Sonic <Icon name="ext" size={13} /></a>
          </span>
          {GAME.x && (
            <a className="chip" href={GAME.x} target="_blank" rel="noreferrer" aria-label={`${GAME.name} on X`}>X <Icon name="ext" size={13} /></a>
          )}
        </div>
        <section className="statbar glass" aria-label="The city today">
          <div className="sb"><Icon name="home" /><span><small>Towers</small><b>{city.buildings.length.toLocaleString()} <em>/ {MAX_BUILDINGS.toLocaleString()}</em></b><i className="sb-bar"><i style={{ width: `${(city.buildings.length / MAX_BUILDINGS) * 100}%` }} /></i></span></div>
          <div className="sb"><Icon name="coins" /><span><small>Tax collected</small><b>{compact(city.totalTax)} <em>S</em></b></span></div>
          <div className="sb"><Icon name="cube" /><span><small>Supply runs</small><b>{city.totalPurchases.toLocaleString()}</b></span></div>
          <div className="sb"><Icon name="laurel" /><span><small>Leads the Race</small><b>{leader ? leader.city : "Tied"}</b></span></div>
          {/* Test mode is hidden: a triple click / tap here opens the test lab. */}
          <button className={`sb sb-mode ${city.mode === "testnet" || city.live ? "on" : ""}`} onClick={onModeChipClick} title={chainError() ?? undefined}>
            <span>
              <small>{city.mode === "preview" ? (PRELAUNCH ? GAME.name : "Sample data") : liveCity ? GAME.name : "Test ring"}</small>
              <b><i className="live-dot" />{city.mode === "preview" ? (PRELAUNCH ? "Opening soon" : city.live ? "Live" : "Paused") : liveCity ? (city.chain ? "Live" : chainError() ? "Unreachable" : "Loading") : "On chain"}</b>
            </span>
          </button>
        </section>
      </header>

      {/* Top centre: back to the whole ring. */}
      <button className="ring-pill glass" onClick={() => window.dispatchEvent(new Event("resonance:city"))}>
        <Icon name="ring" size={24} />
        <span>The Whole Grid</span>
        <Icon name="chevron" size={16} />
      </button>

      {/* Top right: day / night and the wallet. */}
      <div className="hud-right">
        <ThemeToggle />
        <WalletButton />
      </div>

      <section className={`sheet glass ${tab ? "open" : ""}`} aria-hidden={!tab}>
        {current && (
          <>
            <div className="sheet-head">
              <span className="sheet-ico"><Icon name={current.icon} size={26} /></span>
              <h2>{current.title}</h2>
              <button className="close" onClick={() => setTab(null)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            <div className="sheet-body">
              {tab === "feed" && <FeedTab />}
              {tab === "build" && <BuildTab />}
              {tab === "mine" && <MyPalazzoTab />}
              {tab === "rank" && <RankingsTab />}
              {tab === "treasury" && <TreasuryTab />}
              {tab === "paper" && <WhitePaper />}
              {tab === "sindaco" && <SindacoTab />}
            </div>
          </>
        )}
      </section>

      {lab && (
        <div className="lab-dialog" role="dialog" aria-modal="true" aria-label="Test lab" onClick={(e) => e.target === e.currentTarget && setLab(false)}>
          <div className="lab-panel glass">
            <div className="sheet-head">
              <h2>Test lab</h2>
              {city.mode === "testnet" && (
                <button className="btn small" onClick={() => setMode("preview")}>Back to preview</button>
              )}
              <button className="close" onClick={() => setLab(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            <div className="sheet-body">
              <TestLab />
            </div>
          </div>
        </div>
      )}

      {!tab && <Guide onTab={(t) => setTab(t)} />}
      <FeedPanel onOpen={() => setTab("feed")} />

      {/* The dock: every page, with Found in the middle. */}
      <nav className="dock glass">
        {TABS.map((t) => (
          <button key={t.key} className={`${tab === t.key ? "on" : ""}${t.key === "build" ? " found" : ""}`} onClick={() => setTab(tab === t.key ? null : t.key)}>
            {t.key === "build" ? <><Icon name="plus" size={20} stroke={1.8} /><span>{t.label}</span></> : <><Icon name={t.icon} size={26} /><span>{t.label}</span></>}
          </button>
        ))}
      </nav>
    </main>
  );
}
