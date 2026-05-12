"use client";

import { useState } from "react";

export function Uploader({ onUploaded }: { onUploaded: (id: string, file: File) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      const { id } = (await res.json()) as { id: string };
      onUploaded(id, file);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-10 flex flex-col items-center gap-4">
      <div className="label">Step 1 — Upload episode</div>
      <h2 className="font-serif text-2xl">Drop an MP3 to begin</h2>
      <label className="primary cursor-pointer">
        {busy ? "Uploading…" : "Choose MP3"}
        <input
          type="file"
          accept="audio/mpeg,audio/mp3,.mp3"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </label>
      {err && <div className="text-sm text-[var(--color-orange)]">{err}</div>}
    </div>
  );
}
