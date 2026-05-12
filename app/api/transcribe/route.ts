import { NextRequest, NextResponse } from "next/server";
import { audioPath, readMeta, writeMeta } from "@/lib/storage";
import { transcribeFile } from "@/lib/openai";

export const runtime = "nodejs";
export const maxDuration = 600;

export async function POST(req: NextRequest) {
  const { id } = (await req.json()) as { id: string };
  const meta = await readMeta(id);

  const t = await transcribeFile(audioPath(id));
  meta.transcript = {
    language: t.language,
    text: t.text,
    segments: t.segments,
  };
  if (t.segments.length > 0) {
    meta.durationSec = t.segments[t.segments.length - 1].end;
  }
  await writeMeta(meta);

  return NextResponse.json({
    segments: meta.transcript.segments,
    durationSec: meta.durationSec,
  });
}
