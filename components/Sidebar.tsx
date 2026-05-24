"use client";

import { useEffect, useState } from "react";

export type LibraryItem = {
  id: string;
  filename: string;
  createdAt: number;
  durationSec: number | null;
  hasVoice: boolean;
  hasTranscript: boolean;
  folds: number;
};

export function Sidebar({
  activeId,
  onSelect,
  onNewUpload,
  refreshKey,
}: {
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewUpload: () => void;
  refreshKey: number;
}) {
  const [items, setItems] = useState<LibraryItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/episodes");
        if (!r.ok) return;
        const data = (await r.json()) as LibraryItem[];
        if (!cancelled) setItems(data);
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [refreshKey]);

  return (
    <aside className="w-72 shrink-0 border-r border-[var(--color-ink-2)]/15 px-5 py-10 flex flex-col gap-6 min-h-screen">
      <div>
        <div className="label">Library</div>
        <div className="font-serif text-2xl mt-1">Podcasts</div>
      </div>

      <button
        onClick={onNewUpload}
        className="w-full border border-[var(--color-orange)] text-[var(--color-orange)] py-3 rounded-md font-mono text-xs uppercase tracking-[0.1em] hover:bg-[var(--color-orange)]/5"
      >
        + New Upload
      </button>

      <div className="flex flex-col gap-1">
        {items.length === 0 && (
          <div className="label opacity-60">No episodes yet</div>
        )}
        {items.map((item, idx) => {
          const active = item.id === activeId;
          const display = (item.filename ?? "").replace(/\.mp3$/i, "");
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`text-left px-3 py-3 rounded-md border-l-2 transition-colors ${
                active
                  ? "border-[var(--color-orange)] bg-[var(--color-orange)]/5"
                  : "border-transparent hover:bg-black/5"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="label opacity-50 w-5">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full ${
                    item.hasTranscript && item.hasVoice
                      ? "bg-green-600"
                      : "bg-[var(--color-ink-2)] opacity-40"
                  }`}
                />
                <span className="font-mono text-sm truncate flex-1">
                  {display || "Untitled"}
                </span>
              </div>
              <div className="label mt-1 ml-7 opacity-60">
                {relativeDay(item.createdAt)}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function relativeDay(ts: number): string {
  const now = new Date();
  const then = new Date(ts);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfThen = new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime();
  const daysAgo = Math.round((startOfToday - startOfThen) / (1000 * 60 * 60 * 24));
  if (daysAgo <= 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo < 7) return `${daysAgo} days ago`;
  return then.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
