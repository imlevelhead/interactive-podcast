import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import { clipPath, readMeta, writeMeta } from "@/lib/storage";
import { cloneVoiceFromWav } from "@/lib/elevenlabs";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const id = form.get("id");
  const clip = form.get("clip");
  const startSec = Number(form.get("startSec"));
  const endSec = Number(form.get("endSec"));

  if (typeof id !== "string" || !(clip instanceof File)) {
    return NextResponse.json({ error: "missing id or clip" }, { status: 400 });
  }

  const meta = await readMeta(id);
  const buf = Buffer.from(await clip.arrayBuffer());
  await fs.writeFile(clipPath(id), buf);

  const voiceId = await cloneVoiceFromWav(`podcast-${id}`, buf);

  meta.voiceId = voiceId;
  meta.cloneClip = { startSec, endSec };
  await writeMeta(meta);

  return NextResponse.json({ voiceId });
}
