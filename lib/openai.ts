import OpenAI, { toFile } from "openai";
import { createReadStream } from "node:fs";
import { basename } from "node:path";

let _client: OpenAI | null = null;
function client() {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      maxRetries: 3,
      timeout: 10 * 60 * 1000,
    });
  }
  return _client;
}

export const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? "gpt-5";
export const FALLBACK_CHAT_MODEL = "gpt-4o";
export const EMBED_MODEL = "text-embedding-3-small";

export type WhisperSegment = {
  id: number;
  start: number;
  end: number;
  text: string;
};

export async function transcribeFile(filePath: string): Promise<{
  language: string;
  text: string;
  segments: WhisperSegment[];
}> {
  const file = await toFile(createReadStream(filePath), basename(filePath));
  const res = await client().audio.transcriptions.create({
    file,
    model: "whisper-1",
    response_format: "verbose_json",
    timestamp_granularities: ["segment"],
  });
  const r = res as unknown as {
    language: string;
    text: string;
    segments: WhisperSegment[];
  };
  return {
    language: r.language,
    text: r.text,
    segments: r.segments.map((s) => ({
      id: s.id,
      start: s.start,
      end: s.end,
      text: s.text.trim(),
    })),
  };
}

export async function transcribeBuffer(buf: Buffer, filename = "audio.webm") {
  const file = new File([new Uint8Array(buf)], filename, { type: "audio/webm" });
  const res = await client().audio.transcriptions.create({
    file,
    model: "whisper-1",
  });
  return (res as { text: string }).text.trim();
}

export async function chat(messages: { role: "system" | "user" | "assistant"; content: string }[]) {
  try {
    const res = await client().chat.completions.create({
      model: CHAT_MODEL,
      messages,
      temperature: 0.7,
    });
    return res.choices[0]?.message?.content?.trim() ?? "";
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/model/i.test(msg) && CHAT_MODEL !== FALLBACK_CHAT_MODEL) {
      const res = await client().chat.completions.create({
        model: FALLBACK_CHAT_MODEL,
        messages,
        temperature: 0.7,
      });
      return res.choices[0]?.message?.content?.trim() ?? "";
    }
    throw err;
  }
}

export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await client().embeddings.create({ model: EMBED_MODEL, input: texts });
  return res.data.map((d) => d.embedding);
}

export function cosineDistance(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const sim = dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  return 1 - sim;
}
