"use client";

import { useState } from "react";
import { Uploader } from "@/components/Uploader";
import { ClipSelector } from "@/components/ClipSelector";
import { Player } from "@/components/Player";

type Step = "upload" | "clip" | "play";

export default function Home() {
  const [step, setStep] = useState<Step>("upload");
  const [episodeId, setEpisodeId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);

  return (
    <main className="max-w-5xl mx-auto px-6 py-12 flex flex-col gap-10">
      <header className="flex items-baseline justify-between">
        <div>
          <div className="label">Interactive Podcast</div>
          <h1 className="font-serif text-4xl mt-1">Talk to any podcast.</h1>
        </div>
        <a
          className="label hover:underline"
          href="https://github.com/"
          target="_blank"
          rel="noreferrer"
        >
          README →
        </a>
      </header>

      {step === "upload" && (
        <Uploader
          onUploaded={(id, f) => {
            setEpisodeId(id);
            setFile(f);
            setStep("clip");
          }}
        />
      )}

      {step === "clip" && episodeId && file && (
        <ClipSelector
          episodeId={episodeId}
          file={file}
          onCloned={() => setStep("play")}
        />
      )}

      {step === "play" && episodeId && (
        <Player episodeId={episodeId} />
      )}

      <footer className="label opacity-60 mt-12">
        Pipeline · Whisper · GPT bridge · ElevenLabs request stitching · embedding deltas drive the yellow squiggle
      </footer>
    </main>
  );
}
