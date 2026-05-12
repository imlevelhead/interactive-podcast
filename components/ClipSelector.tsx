"use client";

import { useEffect, useRef, useState } from "react";
import { computePeaks, encodeWav } from "@/lib/wav";

const MIN_LEN = 10;
const MAX_LEN = 15;
const BINS = 600;

export function ClipSelector({
  file,
  episodeId,
  onCloned,
}: {
  file: File;
  episodeId: string;
  onCloned: (voiceId: string) => void;
}) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [duration, setDuration] = useState(0);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(MIN_LEN);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    (async () => {
      const arr = await file.arrayBuffer();
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(arr.slice(0));
      setAudioBuffer(buf);
      setDuration(buf.duration);
      setPeaks(computePeaks(buf, BINS));
      setEnd(Math.min(MIN_LEN, buf.duration));
    })();
  }, [file]);

  useEffect(() => {
    if (!peaks || !canvasRef.current) return;
    const c = canvasRef.current;
    const ctx = c.getContext("2d")!;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    const binW = w / peaks.length;
    const sx = (start / duration) * w;
    const ex = (end / duration) * w;

    ctx.fillStyle = "rgba(232,180,58,0.18)";
    ctx.fillRect(sx, 0, ex - sx, h);

    peaks.forEach((p, i) => {
      const x = i * binW;
      const inside = x >= sx && x <= ex;
      ctx.fillStyle = inside ? "#d75d2c" : "#4a4640";
      const barH = Math.max(1, p * h * 0.9);
      ctx.fillRect(x, (h - barH) / 2, Math.max(1, binW - 0.5), barH);
    });

    ctx.strokeStyle = "#1a1815";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, 0, ex - sx, h);
  }, [peaks, start, end, duration]);

  function onCanvasDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const t = (x / rect.width) * duration;
    const len = end - start;
    let newStart = Math.max(0, Math.min(duration - len, t - len / 2));
    setStart(newStart);
    setEnd(newStart + len);
  }

  function previewClip() {
    const url = URL.createObjectURL(file);
    if (previewRef.current) {
      previewRef.current.pause();
    }
    const audio = new Audio(url);
    previewRef.current = audio;
    audio.currentTime = start;
    audio.play();
    const stopAt = end;
    const tick = () => {
      if (audio.currentTime >= stopAt) {
        audio.pause();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  async function submit() {
    if (!audioBuffer) return;
    setBusy(true);
    setErr(null);
    try {
      const wav = encodeWav(audioBuffer, start, end);
      const fd = new FormData();
      fd.append("id", episodeId);
      fd.append("clip", new File([wav], "clip.wav", { type: "audio/wav" }));
      fd.append("startSec", String(start));
      fd.append("endSec", String(end));
      const res = await fetch("/api/clone-voice", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      const { voiceId } = (await res.json()) as { voiceId: string };
      onCloned(voiceId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const len = end - start;

  return (
    <div className="card p-8 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="label">Step 2 — Pick a 10–15s voice sample</div>
          <h2 className="font-serif text-2xl mt-1">
            Find a spot where the host is talking clearly
          </h2>
        </div>
        <div className="label">{fmt(start)} → {fmt(end)} ({len.toFixed(1)}s)</div>
      </div>

      <canvas
        ref={canvasRef}
        width={1200}
        height={140}
        className="w-full h-[140px] cursor-pointer rounded-md bg-[var(--color-cream-2)]"
        onMouseDown={onCanvasDown}
      />

      <div className="flex gap-4 items-center">
        <label className="label">Length</label>
        <input
          type="range"
          min={MIN_LEN}
          max={MAX_LEN}
          step={0.5}
          value={len}
          onChange={(e) => {
            const newLen = Number(e.target.value);
            const newEnd = Math.min(duration, start + newLen);
            setEnd(newEnd);
          }}
        />
        <span className="label">{len.toFixed(1)}s</span>
        <div className="ml-auto flex gap-2">
          <button className="ghost" onClick={previewClip} disabled={!peaks}>
            Preview
          </button>
          <button className="primary" disabled={!audioBuffer || busy} onClick={submit}>
            {busy ? "Cloning voice…" : "Clone this voice"}
          </button>
        </div>
      </div>

      {err && <div className="text-sm text-[var(--color-orange)]">{err}</div>}
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}
