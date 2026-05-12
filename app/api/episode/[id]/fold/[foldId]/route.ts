import { createReadStream, statSync } from "node:fs";
import { foldAudioPath } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; foldId: string }> }
) {
  const { id, foldId } = await params;
  const file = foldAudioPath(id, foldId);
  const stat = statSync(file);
  const stream = createReadStream(file);
  return new Response(stream as unknown as ReadableStream, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(stat.size),
      "Accept-Ranges": "bytes",
    },
  });
}
