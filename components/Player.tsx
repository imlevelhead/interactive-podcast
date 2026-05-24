"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EpisodeMeta, Fold } from "@/lib/storage";
import { fmtSeconds as fmt } from "@/lib/time";

type Phase = "idle" | "listening" | "thinking" | "speaking";

export function Player({ episodeId, onChange }: { episodeId: string; onChange?: () => void }) {
  const [meta, setMeta] = useState<EpisodeMeta | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activeFold, setActiveFold] = useState<Fold | null>(null);
  const [foldProgress, setFoldProgress] = useState(0);
  const [questionText, setQuestionText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const foldAudioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const spaceDownRef = useRef(false);

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/episode/${episodeId}`);
    if (r.ok) setMeta(await r.json());
  }, [episodeId]);

  useEffect(() => { refresh(); }, [refresh]);

  const needsTranscript = meta && !meta.transcript;
  const duration = meta?.durationSec ?? 0;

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
      onChange?.();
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

  function nudge(delta: number) {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min((meta?.durationSec ?? a.duration) || 0, a.currentTime + delta));
  }

  async function startHold() {
    if (!meta?.voiceId || !meta.transcript || phase !== "idle") return;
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
    if (!rec || phase !== "listening") return;
    setPhase("thinking");
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      rec.stop();
    });
    rec.stream.getTracks().forEach((t) => t.stop());

    const blob = new Blob(chunksRef.current, { type: "audio/webm" });
    const at = audioRef.current?.currentTime ?? 0;

    const fd = new FormData();
    fd.append("id", episodeId);
    fd.append("currentTime", String(at));
    fd.append("audio", new File([blob], "user.webm", { type: "audio/webm" }));
    await sendTurn(fd);
  }

  async function submitTypedQuestion() {
    const q = questionText.trim();
    if (!q || !meta?.voiceId || !meta.transcript || phase !== "idle") return;
    audioRef.current?.pause();
    setPlaying(false);
    setPhase("thinking");

    const at = audioRef.current?.currentTime ?? 0;
    const fd = new FormData();
    fd.append("id", episodeId);
    fd.append("currentTime", String(at));
    fd.append("question", q);
    setQuestionText("");
    await sendTurn(fd);
  }

  function disposeFoldAudio() {
    const a = foldAudioRef.current;
    if (!a) return;
    a.pause();
    a.src = "";
    a.onloadedmetadata = null;
    a.ontimeupdate = null;
    a.onended = null;
    foldAudioRef.current = null;
  }

  useEffect(() => {
    return () => { disposeFoldAudio(); };
  }, []);

  async function sendTurn(fd: FormData) {
    disposeFoldAudio();
    try {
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
      onChange?.();

      setPhase("speaking");
      const foldAudio = new Audio(data.audioUrl);
      foldAudioRef.current = foldAudio;
      foldAudio.onloadedmetadata = () => {
        newFold.durationSec = foldAudio.duration;
        setActiveFold({ ...newFold });
      };
      foldAudio.ontimeupdate = () => {
        setFoldProgress(foldAudio.currentTime / (foldAudio.duration || 1));
      };
      foldAudio.onended = () => {
        setActiveFold(null);
        setFoldProgress(0);
        setPhase("idle");
        if (audioRef.current) {
          audioRef.current.currentTime = data.resumeAt;
          audioRef.current.play();
          setPlaying(true);
        }
      };
      foldAudio.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (spaceDownRef.current) return;
      spaceDownRef.current = true;
      e.preventDefault();
      startHold();
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code !== "Space") return;
      if (!spaceDownRef.current) return;
      spaceDownRef.current = false;
      e.preventDefault();
      endHold();
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.voiceId, meta?.transcript, phase]);

  const title = (meta?.filename ?? "").replace(/\.mp3$/i, "");
  const minutes = duration ? Math.max(1, Math.round(duration / 60)) : null;

  return (
    <div className="flex flex-col gap-10">
      <EpisodeHeader title={title} minutes={minutes} />

      {needsTranscript ? (
        <div className="bracket">
          <Corners />
          <div className="flex flex-col items-center gap-3">
            <div className="label">Step 3 — Transcribe</div>
            <p className="font-serif text-lg text-center">
              We need a timestamped transcript so the host knows where to bridge back into.
            </p>
            <button className="primary" disabled={transcribing} onClick={runTranscribe}>
              {transcribing ? "Transcribing with Whisper…" : "Transcribe with Whisper"}
            </button>
            {err && <div className="text-sm text-[var(--color-orange)]">{err}</div>}
          </div>
        </div>
      ) : (
        <>
          <NowPlayingCard
            duration={duration}
            currentTime={currentTime}
            folds={meta?.folds ?? []}
            activeFold={activeFold}
            foldProgress={foldProgress}
            playing={playing}
            phase={phase}
            onSeek={(t) => { if (audioRef.current) audioRef.current.currentTime = t; }}
            onTogglePlay={togglePlay}
            onNudge={nudge}
          />

          <AskCard
            questionText={questionText}
            setQuestionText={setQuestionText}
            onSubmitText={submitTypedQuestion}
            onHoldStart={startHold}
            onHoldEnd={endHold}
            phase={phase}
            disabled={!meta?.voiceId}
          />

          {activeFold && <FoldPanel fold={activeFold} />}
          {meta?.folds && meta.folds.length > 0 && <FoldsList folds={meta.folds} />}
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

function EpisodeHeader({ title, minutes }: { title: string; minutes: number | null }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="label">Episode</div>
      <h2 className="font-serif text-3xl">{title || "Untitled"}</h2>
      <div className="label opacity-70">
        {minutes ? `${minutes} min` : "—"} <span className="mx-2">·</span> Interactive
      </div>
    </div>
  );
}

function NowPlayingCard({
  duration, currentTime, folds, activeFold, foldProgress,
  playing, phase, onSeek, onTogglePlay, onNudge,
}: {
  duration: number;
  currentTime: number;
  folds: Fold[];
  activeFold: Fold | null;
  foldProgress: number;
  playing: boolean;
  phase: Phase;
  onSeek: (t: number) => void;
  onTogglePlay: () => void;
  onNudge: (delta: number) => void;
}) {
  return (
    <div className="bracket">
      <Corners />

      <div className="label mb-8">Now Playing</div>

      <ProgressBar
        duration={duration}
        currentTime={currentTime}
        folds={folds}
        activeFold={activeFold}
        foldProgress={foldProgress}
        onSeek={onSeek}
      />

      <div className="flex justify-between mt-3">
        <span className="label">{fmt(currentTime)}</span>
        <span className="label">{fmt(duration)}</span>
      </div>

      <div className="flex items-end justify-center gap-12 mt-8">
        <button className="transport-btn" onClick={() => onNudge(-10)} disabled={phase !== "idle"}>
          <RewindIcon />
          <span className="label">10s</span>
        </button>
        <button className="transport-btn play" onClick={onTogglePlay} disabled={phase !== "idle"}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button className="transport-btn" onClick={() => onNudge(30)} disabled={phase !== "idle"}>
          <ForwardIcon />
          <span className="label">30s</span>
        </button>
      </div>
    </div>
  );
}

function AskCard({
  questionText, setQuestionText, onSubmitText,
  onHoldStart, onHoldEnd, phase, disabled,
}: {
  questionText: string;
  setQuestionText: (v: string) => void;
  onSubmitText: () => void;
  onHoldStart: () => void;
  onHoldEnd: () => void;
  phase: Phase;
  disabled: boolean;
}) {
  const live = phase === "listening";
  const busy = phase === "thinking" || phase === "speaking";
  const status =
    phase === "listening" ? "Listening…" :
    phase === "thinking"  ? "Thinking…" :
    phase === "speaking"  ? "Speaking…" : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="label">Ask a Question</div>
      <div className="bracket">
        <Corners />

        <div className="flex items-center gap-2">
          <input
            className="ask-input"
            placeholder="Type your question…"
            value={questionText}
            disabled={disabled || busy}
            onChange={(e) => setQuestionText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onSubmitText(); }}
          />
          <button
            className="ask-btn"
            onClick={onSubmitText}
            disabled={disabled || busy || !questionText.trim()}
          >
            Ask
          </button>
        </div>

        <div className="flex items-center gap-4 my-6">
          <div className="h-px flex-1 bg-[var(--color-ink-2)] opacity-20" />
          <div className="label opacity-60">or</div>
          <div className="h-px flex-1 bg-[var(--color-ink-2)] opacity-20" />
        </div>

        <div className="flex items-center gap-5">
          <button
            className={`mic-tile ${live ? "live" : ""}`}
            disabled={disabled || busy}
            onMouseDown={onHoldStart}
            onMouseUp={onHoldEnd}
            onMouseLeave={() => { if (live) onHoldEnd(); }}
            onTouchStart={(e) => { e.preventDefault(); onHoldStart(); }}
            onTouchEnd={(e) => { e.preventDefault(); onHoldEnd(); }}
            aria-label="Hold to speak"
          >
            <MicIcon />
          </button>
          <div className="flex flex-col gap-1">
            <div className="label">{status ?? "Hold to speak"}</div>
            <div className="flex items-center gap-2 label opacity-70">
              <span>Press</span>
              <span className="kbd">Space</span>
            </div>
          </div>
        </div>
      </div>
    </div>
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

  const playPct = duration ? (currentTime / duration) * 100 : 0;

  return (
    <div
      ref={ref}
      className="relative h-8 cursor-pointer select-none"
      onClick={(e) => {
        if (!ref.current || !duration) return;
        const r = ref.current.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * duration);
      }}
    >
      {/* track */}
      <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-[var(--color-ink-2)] opacity-30" />
      {/* played */}
      <div
        className="absolute top-1/2 -translate-y-1/2 h-px bg-[var(--color-orange)]"
        style={{ left: 0, width: `${playPct}%` }}
      />
      {/* squiggles (drawn on top, near their fold positions) */}
      {allFolds.map((f) => (
        <Squiggle
          key={f.id}
          fold={f}
          duration={duration}
          isActive={activeFold?.id === f.id}
          progress={activeFold?.id === f.id ? foldProgress : 1}
        />
      ))}
      {/* playhead */}
      <div
        className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--color-orange)]"
        style={{ left: `calc(${playPct}% - 4px)` }}
      />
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
  const pathD = useMemo(() => {
    const points = fold.squiggle.length > 0 ? fold.squiggle : [0.3, 0.5, 0.4, 0.6, 0.3];
    const w = 100;
    const h = 100;
    const yMid = h / 2;
    const samples = 80;
    const cycles = Math.max(2, points.length - 1);
    const d: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const idxF = t * (points.length - 1);
      const lo = Math.floor(idxF);
      const hi = Math.min(points.length - 1, lo + 1);
      const frac = idxF - lo;
      const amp = points[lo] * (1 - frac) + points[hi] * frac;
      const x = t * w;
      const y = yMid - Math.sin(t * Math.PI * cycles) * amp * h * 0.42;
      d.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    return d.join(" ");
  }, [fold.squiggle]);

  if (!duration) return null;
  const leftPct = (fold.insertedAt / duration) * 100;
  const rightPct = (fold.resumeAt / duration) * 100;
  const widthPct = Math.max(1.5, rightPct - leftPct);

  return (
    <div
      className="absolute top-1/2 -translate-y-1/2"
      style={{ left: `${leftPct}%`, width: `${widthPct}%`, height: 36, transform: "translateY(-50%)" }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
        <path
          d={pathD}
          stroke="#e8b43a"
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ opacity: isActive ? 0.55 : 0.9 }}
        />
        {isActive && (
          <path
            d={pathD}
            stroke="#d75d2c"
            strokeWidth={2.5}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            strokeDasharray="500"
            strokeDashoffset={500 * (1 - progress)}
          />
        )}
        <circle cx={isActive ? 100 * progress : 100} cy={50} r={2.2} fill="#d75d2c" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function FoldPanel({ fold }: { fold: Fold }) {
  return (
    <div className="bracket">
      <Corners />
      <div className="flex flex-col gap-2">
        <div className="label">You asked</div>
        <div className="font-serif text-lg italic">“{fold.userQuestion}”</div>
        <div className="label mt-2">Host (synthesized)</div>
        <div className="font-serif">{fold.answer}</div>
      </div>
    </div>
  );
}

function FoldsList({ folds }: { folds: Fold[] }) {
  return (
    <details className="bracket">
      <Corners />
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

function Corners() {
  return (
    <>
      <Corners />
    </>
  );
}

/* Icons */
function PlayIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="6" y="5" width="4" height="14" />
      <rect x="14" y="5" width="4" height="14" />
    </svg>
  );
}
function RewindIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M11 5L4 12l7 7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ForwardIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M13 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" strokeLinecap="round" />
      <path d="M12 18v3" strokeLinecap="round" />
    </svg>
  );
}
