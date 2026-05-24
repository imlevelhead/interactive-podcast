"use client";

import { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Uploader } from "@/components/Uploader";
import { ClipSelector } from "@/components/ClipSelector";
import { Player } from "@/components/Player";
import { Sidebar } from "@/components/Sidebar";

type Step = "upload" | "clip" | "play";

function HomeInner() {
  const router = useRouter();
  const params = useSearchParams();
  const episodeId = params.get("id");

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [postUploadId, setPostUploadId] = useState<string | null>(null);
  const [libRefresh, setLibRefresh] = useState(0);

  const step: Step =
    episodeId && episodeId === postUploadId && pendingFile ? "clip" :
    episodeId ? "play" : "upload";

  const setUrlId = useCallback((id: string | null) => {
    const sp = new URLSearchParams(Array.from(params.entries()));
    if (id) sp.set("id", id);
    else sp.delete("id");
    router.replace(`/?${sp.toString()}`);
  }, [params, router]);

  const onSelectFromLibrary = (id: string) => {
    setPendingFile(null);
    setPostUploadId(null);
    setUrlId(id);
  };
  const onNewUpload = () => {
    setPendingFile(null);
    setPostUploadId(null);
    setUrlId(null);
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar
        activeId={episodeId}
        onSelect={onSelectFromLibrary}
        onNewUpload={onNewUpload}
        refreshKey={libRefresh}
      />

      <main className="flex-1 max-w-5xl mx-auto px-6 py-12 flex flex-col gap-10">
        <header className="flex items-baseline justify-between">
          {step === "play" ? (
            <div className="label">Interactive Podcast</div>
          ) : (
            <div>
              <div className="label">Interactive Podcast</div>
              <h1 className="font-serif text-4xl mt-1">Talk to any podcast.</h1>
            </div>
          )}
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
              setPendingFile(f);
              setPostUploadId(id);
              setUrlId(id);
              setLibRefresh((n) => n + 1);
            }}
          />
        )}

        {step === "clip" && episodeId && pendingFile && (
          <ClipSelector
            episodeId={episodeId}
            file={pendingFile}
            onCloned={() => {
              setPendingFile(null);
              setPostUploadId(null);
              setLibRefresh((n) => n + 1);
            }}
          />
        )}

        {step === "play" && episodeId && (
          <Player
            episodeId={episodeId}
            onChange={() => setLibRefresh((n) => n + 1)}
          />
        )}

        <footer className="label opacity-60 mt-12">
          Pipeline · Whisper · GPT bridge · ElevenLabs request stitching · embedding deltas drive the yellow squiggle
        </footer>
      </main>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeInner />
    </Suspense>
  );
}
