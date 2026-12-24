"use client";

import { useEffect, useState } from "react";
import { DISTRICTS, TOKENS } from "../lib/config";
import { ago, startFeed, useFeed, type Post } from "../lib/feed";
import { ink } from "../lib/theme";
import Icon from "./Icons";

const when = (a: string) => (a === "now" ? "Just now" : `${a.replace("m", " min").replace("h", " h")} ago`);
const KIND_ICON: Record<string, string> = { score: "ship", build: "laurel", level: "leaf", invite: "spark", news: "eye" };

/** One entry of the Oracle: an emblem, what happened, and when. */
export function PostCard({ p, now }: { p: Post; now: number }) {
  const D = p.city === null ? null : DISTRICTS[p.city];
  return (
    <div className={`entry ${p.kind}`} style={{ ["--c" as string]: D ? D.colour : "var(--gold)", ...(p.token !== undefined ? { ["--t" as string]: ink(TOKENS[p.token]) } : {}) }}>
      <span className="entry-emblem"><Icon name={KIND_ICON[p.kind] ?? "spark"} size={20} /></span>
      <div className="entry-body">
        <p>{p.text}</p>
        <span className="entry-when">{when(ago(p.at, now))}</span>
      </div>
    </div>
  );
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** The Oracle panel on wide screens: the latest three events. */
export function FeedPanel({ onOpen }: { onOpen?: () => void }) {
  const posts = useFeed();
  const now = useNow();
  useEffect(() => startFeed(), []);
  const fresh = posts.filter((p) => now - p.at < 10 * 60_000).length;
  return (
    <aside className="oracle glass" aria-label="The Oracle">
      <button className="oracle-head" onClick={onOpen}>
        <Icon name="spark" size={20} />
        <span>The Oracle</span>
        {fresh > 0 && <i className="badge">{Math.min(9, fresh)}</i>}
      </button>
      {posts.slice(0, 3).map((p) => (
        <PostCard key={p.id} p={p} now={now} />
      ))}
    </aside>
  );
}

/** The full feed, as a tab (used on phones). */
export function FeedTab() {
  const posts = useFeed();
  const now = useNow();
  useEffect(() => startFeed(), []);
  return (
    <div className="tab feed-list">
      {posts.map((p) => (
        <PostCard key={p.id} p={p} now={now} />
      ))}
    </div>
  );
}
