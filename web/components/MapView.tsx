"use client";

import { useEffect, useRef, useState } from "react";
import { RingScene } from "../lib/world";
import { DISTRICTS, GAME, LIVE, TOKENS, cityToken, levelForUsd } from "../lib/config";
import { focus, getCity, onCityEvent, useCity, type CityEvent } from "../lib/store";
import { ago as agoShort } from "../lib/feed";
import { paintingUrl } from "../lib/painting";
import Icon from "./Icons";
import { ink, useTheme } from "../lib/theme";

const fmtTokens = (n: number) =>
  n.toLocaleString("en-US", { notation: n >= 100_000 ? "compact" : "standard", maximumFractionDigits: n >= 100 ? 0 : 2 });

/** A proclamation: the ring announces an event like a film's lower third (no box, no card). */
type Proclamation = { kicker: string; big: string; sub: string; color: string };

export default function MapView() {
  const host = useRef<HTMLDivElement>(null);
  const inscriptions = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RingScene | null>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const [noGL, setNoGL] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [colony, setColony] = useState<number | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [procl, setProcl] = useState<(Proclamation & { key: number }) | null>(null);
  // Proclamations wait their turn: several events in a row read one after another.
  const queue = useRef<Proclamation[]>([]);
  const showing = useRef(false);
  const proclaim = (c: Proclamation) => {
    if (!showing.current) {
      showing.current = true;
      setProcl({ key: Date.now() + Math.random(), ...c });
    } else if (queue.current.length < 6) queue.current.push(c);
  };
  const next = () => {
    const n = queue.current.shift();
    if (n) setProcl({ key: Date.now() + Math.random(), ...n });
    else {
      showing.current = false;
      setProcl(null);
    }
  };
  const city = useCity();
  const theme = useTheme();

  // One scene for the page's life: the theme only relights it.
  useEffect(() => {
    const scene = new RingScene({
      onSelect: (id) => { setSelected(id); if (id) setColony(null); },
      onColony: (c) => { setColony(c); setSelected(null); scene.select(null); if (c !== null) scene.flyToColony(c); },
    });
    if (!scene.init(host.current!, theme)) {
      setNoGL(true);
      return;
    }
    sceneRef.current = scene;
    scene.setLabels(labels.current);
    scene.setInscriptionHost(inscriptions.current);
    const s = getCity();
    scene.sync(s.buildings, false, s.me);
    setReady(true);

    const announce = (e: CityEvent, ago?: string): Proclamation | null => {
      const live = getCity().mode === "testnet";
      const when = ago ? ` · ${ago}` : "";
      if (e.type === "bought") {
        const on = DISTRICTS.filter((d) => cityToken(d) === e.token).map((d) => d.city).join(" and ");
        return { kicker: `A supply run landed${when}`, big: `${Math.round(e.tokens).toLocaleString()} ${TOKENS[e.token].token}`, sub: e.buildings === 1 ? `for the one tower of ${on}` : `shared by the ${e.buildings.toLocaleString()} towers of ${on}`, color: ink(TOKENS[e.token]) };
      }
      // Live ring: every new home and level-up is proclaimed (the preview keeps its own pace).
      if (!live) return null;
      if (e.type === "built") {
        const D = DISTRICTS[e.building.district];
        return { kicker: `A tower is built${when}`, big: `No. ${e.building.id}, ${D.city}`, sub: `a ${D.styles[e.building.style].toLowerCase()} near the ${D.landmark.toLowerCase()}`, color: D.colour };
      }
      if (e.type === "levelUp") {
        const D = DISTRICTS[e.building.district];
        return { kicker: `A new floor${when}`, big: `No. ${e.building.id} rises to level ${e.from + 1}`, sub: D.city, color: D.colour };
      }
      return null;
    };
    const off = onCityEvent((e) => {
      // Seen where it happens: words rise from the place itself.
      if (e.type === "bought") {
        const cols = DISTRICTS.filter((d) => cityToken(d) === e.token).map((d) => d.id);
        scene.celebrate(cols);
        const per = e.buildings > 0 ? e.tokens / e.buildings : e.tokens;
        cols.forEach((c) => scene.inscribe({ colony: c }, `+${fmtTokens(Math.round(e.tokens))} ${TOKENS[e.token].token}`, `${fmtTokens(per)} for each tower`, ink(TOKENS[e.token])));
      }
      if (e.type === "built") scene.inscribe({ home: e.building.id }, `No. ${e.building.id}`, "built", DISTRICTS[e.building.district].colour);
      if (e.type === "levelUp") scene.inscribe({ home: e.building.id }, `Level ${e.from + 1}`, `No. ${e.building.id}`, "#e6d3a6");
      if (e.type === "invited") { scene.burstAt(e.building.id); scene.inscribe({ home: e.building.id }, "A beacon lit", `No. ${e.building.id}`, "#e6d3a6"); }
      // Someone just arrived: recent real history is read out, one proclamation after another.
      if (e.type === "history") {
        for (const h of e.events.slice(-4)) {
          const a = agoShort(h.at);
          const c = announce(h.event, a === "now" ? "just now" : `${a} ago`);
          if (c) proclaim(c);
        }
      }
      const c = announce(e);
      if (c) proclaim(c);
      if (e.type === "focus") {
        scene.flyTo(e.id);
        scene.select(e.id);
        setSelected(e.id);
        setColony(null);
      }
    });
    return () => {
      off();
      scene.destroy();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  // Share links: ?tower=12 flies to tower No. 12 and opens its card; ?district=echo opens a district.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (!ready || deepLinked.current) return;
    const q = new URLSearchParams(window.location.search);
    // A link into the real (or a test) ring waits for that ring, not the sample data shown first.
    if ((LIVE.vault || q.get("city")) && city.mode !== "testnet") return;
    const want = Number(q.get("tower") ?? q.get("palazzo"));
    const col = q.get("district");
    if (col !== null && !want) {
      deepLinked.current = true;
      const i = DISTRICTS.findIndex((d) => d.city.toLowerCase() === col.toLowerCase());
      if (i >= 0) setTimeout(() => { setColony(i); sceneRef.current?.flyToColony(i, true); }, 50);
      return;
    }
    if (!want) {
      deepLinked.current = true;
      return;
    }
    if (city.buildings.some((b) => b.id === want)) {
      deepLinked.current = true;
      setTimeout(() => focus(want), 600);
    }
  }, [ready, city.buildings, city.mode]);

  const shownMode = useRef(city.mode);
  useEffect(() => {
    if (!ready) return;
    const sc = sceneRef.current;
    if (!sc) return;
    if (shownMode.current !== city.mode) {
      shownMode.current = city.mode;
      sc.reset();
      setSelected(null);
      setColony(null);
      sc.sync(city.buildings, false, city.me);
      return;
    }
    sc.sync(city.buildings, true, city.me);
  }, [city.buildings, city.mode, city.me, ready]);

  // The colony leading this week's Games (most new homes; none on a tie).
  const top = Math.max(0, ...city.newBuilds);
  const leader = top > 0 && city.newBuilds.filter((n) => n === top).length === 1 ? city.newBuilds.indexOf(top) : -1;
  useEffect(() => {
    sceneRef.current?.setLeader(leader);
  }, [leader, ready]);

  // While a folio is open, the crown and the action make room on the right (see globals.css).
  const folioOpen = colony !== null || !!selected;
  useEffect(() => {
    if (folioOpen) document.documentElement.dataset.folio = "1";
    else delete document.documentElement.dataset.folio;
  }, [folioOpen]);

  useEffect(() => {
    const ring = () => { setSelected(null); setColony(null); sceneRef.current?.select(null); sceneRef.current?.flyHome(); };
    window.addEventListener("resonance:city", ring);
    return () => window.removeEventListener("resonance:city", ring);
  }, []);

  const sel = selected ? city.buildings[selected - 1] : null;
  const d = sel ? DISTRICTS[sel.district] : null;
  const col = colony !== null ? DISTRICTS[colony] : null;
  const closeAll = () => {
    setSelected(null);
    setColony(null);
    sceneRef.current?.select(null);
    sceneRef.current?.flyHome();
  };

  return (
    <div className="map">
      <div ref={host} className="map-canvas" />
      {/* a soft depth of field at the edges, like a tilt-shift lens */}
      <div className="dof" aria-hidden />
      <div className="map-overlay">
        <div ref={(el) => { labels.current[0] = el; }} className="place-label main" onClick={closeAll}>
          <span className="pl-name">The Core</span>
          <span className="pl-line" />
        </div>
        {DISTRICTS.map((D, i) => (
          <div
            key={D.city}
            ref={(el) => { labels.current[i + 1] = el; }}
            className={`place-label${colony === i ? " sel" : ""}${leader === D.id ? " lead" : ""}`}
            style={{ ["--c" as string]: D.colour, ["--t" as string]: ink(TOKENS[cityToken(D)]) }}
            onClick={() => { setColony(i); setSelected(null); sceneRef.current?.select(null); sceneRef.current?.flyToColony(i); }}
          >
            {leader === D.id && <span className="pl-lead">Leads the Race</span>}
            <span className="pl-name">{D.city}</span>
            <span className="pl-sub">{(city.districtCount[D.id] ?? 0).toLocaleString()} {GAME.buildings} · {TOKENS[cityToken(D)].token}</span>
            <span className="pl-line" />
          </div>
        ))}
      </div>
      <div ref={inscriptions} className="inscriptions" aria-hidden />
      {!ready && !noGL && <div className="map-loading">Raising the city</div>}
      {noGL && <div className="map-loading">This device can&apos;t draw the ring in 3D. Everything else works from the menu.</div>}
      {procl && (
        <div key={procl.key} className="notice glass" style={{ ["--c" as string]: procl.color }} onAnimationEnd={(e) => { if (e.animationName === "procl") next(); }} aria-live="polite">
          <span className="notice-emblem"><Icon name={procl.kicker.startsWith("A supply") ? "comet" : procl.kicker.startsWith("A new floor") ? "floor" : "tower"} size={22} /></span>
          <span className="notice-text">
            <small>{procl.kicker}</small>
            <b>{procl.big}</b>
            <span>{procl.sub}</span>
          </span>
        </div>
      )}
      {col && !sel && (
        <article className="card glass" style={{ ["--c" as string]: col.colour }}>
          <div className="card-kicker">District · {col.landmark}<button className="close" onClick={closeAll} aria-label="Close"><Icon name="close" size={18} /></button></div>
          <div className="card-title">
            <img className="card-thumb" alt="" src={paintingUrl({ id: 1, colony: col.id, style: 2, level: 3 })} />
            <h2>{col.city}</h2>
          </div>
          <p className="card-sub">{col.role}.</p>
          <span className="earns"><i className="tokdot" style={{ ["--t" as string]: ink(TOKENS[cityToken(col)]) }} />Earns {TOKENS[cityToken(col)].token}</span>
          <dl className="card-rows">
            <div><dt>Towers</dt><dd>{(city.districtCount[col.id] ?? 0).toLocaleString()}</dd></div>
            <div><dt>New this week</dt><dd>+{city.newBuilds[col.id] ?? 0}</dd></div>
            <div><dt>The Race</dt><dd>{leader === col.id ? "Leading" : "Racing"}</dd></div>
            <div><dt>Token</dt><dd>{TOKENS[cityToken(col)].token}</dd></div>
          </dl>
          <button className="card-btn" onClick={() => window.dispatchEvent(new CustomEvent("resonance:found", { detail: col.id }))}>
            <Icon name="plus" size={18} /> Build a Tower Here
          </button>
        </article>
      )}
      {sel && d && (
        <article className="card glass" style={{ ["--c" as string]: d.colour }}>
          <div className="card-kicker">{d.city} · {d.styles[sel.style]}{sel.earlyBird ? " · Early bird" : ""}<button className="close" onClick={() => { setSelected(null); sceneRef.current?.select(null); }} aria-label="Close"><Icon name="close" size={18} /></button></div>
          <div className="card-title">
            <img className="card-thumb" alt={`Tower No. ${sel.id}`} src={paintingUrl({ id: sel.id, colony: sel.district, style: sel.style, level: levelForUsd(sel.claimedUsd), invites: sel.invites, earlyBird: sel.earlyBird })} />
            <h2>Tower No. {sel.id}</h2>
          </div>
          <span className="earns"><i className="tokdot" style={{ ["--t" as string]: ink(TOKENS[cityToken(d)]) }} />Earns {TOKENS[cityToken(d)].token}</span>
          <dl className="card-rows">
            <div><dt>Earned</dt><dd>${(sel.claimedUsd + sel.pendingUsd).toFixed(2)}</dd></div>
            <div><dt>Level</dt><dd><Icon name="bars" size={15} stroke={1.8} /> {levelForUsd(sel.claimedUsd)}</dd></div>
            <div><dt>Claimed</dt><dd>${sel.claimedUsd.toFixed(2)}</dd></div>
            <div><dt>Pending</dt><dd>${sel.pendingUsd.toFixed(2)}</dd></div>
            {TOKENS.filter((t) => (sel.pendingTokens?.[t.id] ?? 0) > 0 || t.id === cityToken(d)).map((t) => (
              <div key={t.id}><dt>{t.token}</dt><dd>{fmtTokens(sel.pendingTokens?.[t.id] ?? 0)}</dd></div>
            ))}
            <div><dt>Invites</dt><dd>{sel.invites}</dd></div>
            <div><dt>Plot</dt><dd>{d.city} {sel.plot + 1}</dd></div>
            <div><dt>Owner</dt><dd>{sel.owner === city.me ? "You" : sel.owner.length > 20 ? `${sel.owner.slice(0, 6)}…${sel.owner.slice(-4)}` : sel.owner}</dd></div>
          </dl>
          {sel.owner === city.me ? (
            <button className="card-btn" onClick={() => window.dispatchEvent(new Event("resonance:mine"))}><Icon name="gear" size={18} /> Manage Tower</button>
          ) : (
            <button className="card-btn" onClick={() => { navigator.clipboard?.writeText(`${location.origin}${location.pathname}?tower=${sel.id}`).catch(() => {}); setCopiedLink(true); setTimeout(() => setCopiedLink(false), 1400); }}>
              <Icon name="share" size={18} /> {copiedLink ? "Link copied" : "Share this Tower"}
            </button>
          )}
        </article>
      )}
    </div>
  );
}
