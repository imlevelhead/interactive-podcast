"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EpisodeMeta, Fold } from "@/lib/storage";

type Phase = "idle" | "listening" | "thinking" | "speaking";

export function Player({ episodeId }: { episodeId: string }) {
  const [meta, setMeta] = useState<EpisodeMeta | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activeFold, setActiveFold] = useState<Fold | null>(null);
  const [foldProgress, setFoldProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const foldAudioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/episode/${episodeId}`);
    if (r.ok) setMeta(await r.json());
  }, [episodeId]);

  useEffect(() => { refresh(); }, [refresh]);

  const needsTranscript = meta && !meta.transcript;

  async function runTranscribe() {
    setTranscribing(true);
    setErr(null);
    try {
      const r = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: episodeId }),
      });
      if (!r.ok) throw new Error(await r.text());
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setTranscribing(false);
    }
  }

  function togglePlay() {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) { a.play(); setPlaying(true); }
    else { a.pause(); setPlaying(false); }
  }

  async function startHold() {
    if (!meta?.voiceId || !meta.transcript) return;
    audioRef.current?.pause();
    setPlaying(false);
    setPhase("listening");

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream, { mimeType: "audio/webm" });
    recorderRef.current = rec;
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.start();
  }

  async function endHold() {
    const rec = recorderRef.current;
    if (!rec) return;
    setPhase("thinking");
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      rec.stop();
    });
    rec.stream.getTracks().forEach((t) => t.stop());

    const blob = new Blob(chunksRef.current, { type: "audio/webm" });
    const at = audioRef.current?.currentTime ?? 0;

    try {
      const fd = new FormData();
      fd.append("id", episodeId);
      fd.append("currentTime", String(at));
      fd.append("audio", new File([blob], "user.webm", { type: "audio/webm" }));
      const r = await fetch("/api/turn", { method: "POST", body: fd });
      if (!r.ok) throw new Error(await r.text());
      const data = (await r.json()) as {
        foldId: string;
        audioUrl: string;
        resumeAt: number;
        insertedAt: number;
        userQuestion: string;
        answer: string;
        squiggle: number[];
      };

      const newFold: Fold = {
        id: data.foldId,
        insertedAt: data.insertedAt,
        resumeAt: data.resumeAt,
        durationSec: 0,
        userQuestion: data.userQuestion,
        answer: data.answer,
        squiggle: data.squiggle,
      };
      setActiveFold(newFold);

      await refresh();

      setPhase("speaking");
      const foldAudio = new Audio(data.audioUrl);
      foldAudioRef.current = foldAudio;
      foldAudio.addEventListener("loadedmetadata", () => {
        newFold.durationSec = foldAudio.duration;
        setActiveFold({ ...newFold });
      });
      foldAudio.addEventListener("timeupdate", () => {
        setFoldProgress(foldAudio.currentTime / (foldAudio.duration || 1));
      });
      foldAudio.addEventListener("ended", () => {
        setActiveFold(null);
        setFoldProgress(0);
        setPhase("idle");
        if (audioRef.current) {
          audioRef.current.currentTime = data.resumeAt;
          audioRef.current.play();
          setPlaying(true);
        }
      });
      foldAudio.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="card p-6 flex items-center justify-between">
        <div>
          <div className="label">Episode</div>
          <div className="font-serif text-xl">{meta?.filename ?? "…"}</div>
        </div>
        <div className="label">
          {meta?.voiceId ? `Voice ${meta.voiceId.slice(0, 8)}…` : "no voice"}
        </div>
      </div>

      {needsTranscript ? (
        <div className="card p-8 flex flex-col items-center gap-3">
          <div className="label">Step 3 — Transcribe</div>
          <p className="font-serif text-lg">
            We need a timestamped transcript so the host knows where to bridge back into.
          </p>
          <button className="primary" disabled={transcribing} onClick={runTranscribe}>
            {transcribing ? "Transcribing with Whisper…" : "Transcribe with Whisper"}
          </button>
          {err && <div className="text-sm text-[var(--color-orange)]">{err}</div>}
        </div>
      ) : (
        <>
          <ProgressBar
            duration={meta?.durationSec ?? 0}
            currentTime={currentTime}
            folds={meta?.folds ?? []}
            activeFold={activeFold}
            foldProgress={foldProgress}
            onSeek={(t) => {
              if (audioRef.current) audioRef.current.currentTime = t;
            }}
          />

          <div className="flex items-center gap-4">
            <button className="primary" onClick={togglePlay} disabled={phase !== "idle"}>
              {playing ? "Pause" : "Play"}
            </button>
            <HoldButton
              phase={phase}
              onStart={startHold}
              onEnd={endHold}
              disabled={!meta?.voiceId}
            />
            <span className="label ml-auto">
              {fmt(currentTime)} / {fmt(meta?.durationSec ?? 0)}
            </span>
          </div>

          {activeFold && (
            <FoldPanel fold={activeFold} />
          )}

          {meta?.folds && meta.folds.length > 0 && (
            <FoldsList folds={meta.folds} />
          )}

          {err && <div className="text-sm text-[var(--color-orange)]">{err}</div>}
        </>
      )}

      <audio
        ref={audioRef}
        src={`/api/episode/${episodeId}/audio`}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (!meta?.durationSec && meta) {
            setMeta({ ...meta, durationSec: e.currentTarget.duration });
          }
        }}
        preload="metadata"
        className="hidden"
      />
    </div>
  );
}

function HoldButton({
  phase, onStart, onEnd, disabled,
}: {
  phase: Phase;
  onStart: () => void;
  onEnd: () => void;
  disabled: boolean;
}) {
  const label =
    phase === "listening" ? "Release to ask…" :
    phase === "thinking"  ? "Thinking…" :
    phase === "speaking"  ? "Speaking…" : "Hold to interrupt";
  const live = phase === "listening";
  return (
    <button
      className="primary"
      style={{
        background: live ? "var(--color-orange)" : undefined,
      }}
      disabled={disabled || phase === "thinking" || phase === "speaking"}
      onMouseDown={onStart}
      onMouseUp={onEnd}
      onTouchStart={(e) => { e.preventDefault(); onStart(); }}
      onTouchEnd={(e) => { e.preventDefault(); onEnd(); }}
    >
      {label}
    </button>
  );
}

function ProgressBar({
  duration, currentTime, folds, activeFold, foldProgress, onSeek,
}: {
  duration: number;
  currentTime: number;
  folds: Fold[];
  activeFold: Fold | null;
  foldProgress: number;
  onSeek: (t: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const allFolds = useMemo(() => {
    if (!activeFold) return folds;
    return folds.some((f) => f.id === activeFold.id) ? folds : [...folds, activeFold];
  }, [folds, activeFold]);

  return (
    <div
      ref={ref}
      className="relative h-16 bg-[var(--color-gray-track)] rounded-full overflow-hidden cursor-pointer select-none"
      onClick={(e) => {
        if (!ref.current || !duration) return;
        const r = ref.current.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * duration);
      }}
    >
      <div
        className="absolute top-0 bottom-0 left-0 bg-[var(--color-orange)]"
        style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
      />
      {allFolds.map((f) => (
        <Squiggle
          key={f.id}
          fold={f}
          duration={duration}
          isActive={activeFold?.id === f.id}
          progress={activeFold?.id === f.id ? foldProgress : 1}
        />
      ))}
    </div>
  );
}

function Squiggle({
  fold, duration, isActive, progress,
}: {
  fold: Fold;
  duration: number;
  isActive: boolean;
  progress: number;
}) {
  if (!duration) return null;
  const leftPct = (fold.insertedAt / duration) * 100;
  const rightPct = (fold.resumeAt / duration) * 100;
  const widthPct = Math.max(0.6, rightPct - leftPct);

  const points = fold.squiggle.length > 0 ? fold.squiggle : [0.3, 0.5, 0.3];
  const w = 100;
  const h = 100;
  const step = w / Math.max(1, points.length - 1);
  const yMid = h / 2;
  const path: string[] = [];
  points.forEach((p, i) => {
    const amp = (p * h * 0.45);
    const x = i * step;
    const y = yMid + (i % 2 === 0 ? -amp : amp);
    path.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  });

  return (
    <div
      className="absolute top-0 bottom-0"
      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
      >
        <path
          d={path.join(" ")}
          stroke="#e8b43a"
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ opacity: isActive ? 0.45 : 1 }}
        />
        {isActive && (
          <path
            d={path.join(" ")}
            stroke="#d75d2c"
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            strokeDasharray="200"
            strokeDashoffset={200 * (1 - progress)}
          />
        )}
      </svg>
    </div>
  );
}

function FoldPanel({ fold }: { fold: Fold }) {
  return (
    <div className="card p-5 flex flex-col gap-2">
      <div className="label">You asked</div>
      <div className="font-serif text-lg italic">“{fold.userQuestion}”</div>
      <div className="label mt-2">Host (synthesized)</div>
      <div className="font-serif">{fold.answer}</div>
    </div>
  );
}

function FoldsList({ folds }: { folds: Fold[] }) {
  return (
    <details className="card p-5">
      <summary className="label cursor-pointer">Conversation history ({folds.length})</summary>
      <div className="mt-4 flex flex-col gap-4">
        {folds.map((f) => (
          <div key={f.id} className="border-l-2 border-[var(--color-orange)] pl-3">
            <div className="label">{fmt(f.insertedAt)} → {fmt(f.resumeAt)}</div>
            <div className="font-serif italic">“{f.userQuestion}”</div>
            <div className="font-serif text-sm mt-1">{f.answer}</div>
          </div>
        ))}
      </div>
    </details>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}
