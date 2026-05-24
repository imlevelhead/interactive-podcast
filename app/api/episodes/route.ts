import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { readMeta } from "@/lib/storage";

export const runtime = "nodejs";

const ROOT = path.join(process.cwd(), "data", "episodes");

export async function GET() {
  let ids: string[] = [];
  try {
    ids = await fs.readdir(ROOT);
  } catch {
    return NextResponse.json([]);
  }

  const items = await Promise.all(
    ids.map(async (id) => {
      try {
        const m = await readMeta(id);
        return {
          id: m.id,
          filename: m.filename,
          createdAt: m.createdAt,
          durationSec: m.durationSec ?? null,
          hasVoice: !!m.voiceId,
          hasTranscript: !!m.transcript,
          folds: m.folds?.length ?? 0,
        };
      } catch {
        return null;
      }
    })
  );

  return NextResponse.json(
    items.filter((x): x is NonNullable<typeof x> => x !== null)
         .sort((a, b) => b.createdAt - a.createdAt)
  );
}
