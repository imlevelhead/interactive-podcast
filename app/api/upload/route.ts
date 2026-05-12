import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import {
  audioPath,
  ensureEpisodeDir,
  newEpisodeId,
  writeMeta,
} from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "no file" }, { status: 400 });
  }

  const id = await newEpisodeId();
  await ensureEpisodeDir(id);
  const buf = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(audioPath(id), buf);

  await writeMeta({
    id,
    filename: file.name,
    folds: [],
    createdAt: Date.now(),
  });

  return NextResponse.json({ id });
}
