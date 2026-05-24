import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import crypto from "node:crypto";
import { foldAudioPath, readMeta, writeMeta } from "@/lib/storage";
import { chat, cosineDistance, embed, transcribeBuffer } from "@/lib/openai";
import { tts } from "@/lib/elevenlabs";
import { findCurrentSegmentIndex, splitSentences } from "@/lib/segments";

export const runtime = "nodejs";
export const maxDuration = 600;

const SYSTEM_PROMPT = `You are the host of a podcast that the listener is currently playing. The listener just interrupted you with a spoken question.

Your job:
1. Answer in your own voice — first person, conversational, as if you are the host speaking live.
2. Keep it tight: 2 to 4 sentences. Spoken cadence, not written.
3. End with a natural verbal bridge that hands off into the next thing you were already about to say (which will be provided to you as NEXT_SEGMENT). Do not quote NEXT_SEGMENT verbatim or repeat its first sentence — instead, finish your answer with a transition that flows directly into the topic NEXT_SEGMENT begins with.
4. Never break character. Do not say "the next segment" or refer to the recording. You are just talking.`;

function buildUserPrompt(opts: {
  question: string;
  context: string;
  nextSegment: string;
}) {
  return [
    `LISTENER_QUESTION: ${opts.question}`,
    "",
    `RECENT_CONTEXT (what you just said in the podcast, for tone & continuity):`,
    opts.context,
    "",
    `NEXT_SEGMENT (what you were about to say next — bridge into this):`,
    opts.nextSegment,
  ].join("\n");
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const id = form.get("id");
  const currentTime = Number(form.get("currentTime"));
  const userAudio = form.get("audio");
  const typedQuestion = form.get("question");

  if (typeof id !== "string") {
    return NextResponse.json({ error: "missing id" }, { status: 400 });
  }
  if (!(userAudio instanceof File) && typeof typedQuestion !== "string") {
    return NextResponse.json({ error: "provide audio or question" }, { status: 400 });
  }

  const meta = await readMeta(id);
  if (!meta.voiceId) return NextResponse.json({ error: "no voiceId" }, { status: 400 });
  if (!meta.transcript) return NextResponse.json({ error: "no transcript" }, { status: 400 });

  let question: string;
  if (userAudio instanceof File) {
    const userBuf = Buffer.from(await userAudio.arrayBuffer());
    question = await transcribeBuffer(userBuf, userAudio.name || "user.webm");
  } else {
    question = String(typedQuestion).trim();
    if (!question) return NextResponse.json({ error: "empty question" }, { status: 400 });
  }

  const segments = meta.transcript.segments;
  const curIdx = findCurrentSegmentIndex(segments, currentTime);
  const nextIdx = Math.min(curIdx + 1, segments.length - 1);
  const next = segments[nextIdx];
  const prev = segments[curIdx];

  const recent = segments
    .slice(Math.max(0, curIdx - 2), curIdx + 1)
    .map((s) => s.text)
    .join(" ");

  const answer = await chat([
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: buildUserPrompt({ question, context: recent, nextSegment: next.text }),
    },
  ]);

  const audioBuf = await tts({
    voiceId: meta.voiceId,
    text: answer,
    previousText: prev?.text,
    nextText: next.text,
  });

  const foldId = crypto.randomBytes(4).toString("hex");
  await fs.writeFile(foldAudioPath(id, foldId), audioBuf);

  const answerSentences = splitSentences(answer);
  const nextSentences = splitSentences(next.text);
  let squiggle: number[] = [];
  if (answerSentences.length > 0 && nextSentences.length > 0) {
    const [ansEmb, nextEmb] = await Promise.all([
      embed(answerSentences),
      embed(nextSentences),
    ]);
    squiggle = ansEmb.map((v, i) => {
      const rel = answerSentences.length === 1 ? 0 : i / (answerSentences.length - 1);
      const nIdx = Math.min(
        nextEmb.length - 1,
        Math.round(rel * (nextEmb.length - 1))
      );
      const d = cosineDistance(v, nextEmb[nIdx]);
      return Math.max(0, Math.min(1, d));
    });
  }

  const wordsPerSec = 2.6;
  const wordCount = answer.split(/\s+/).length;
  const estDuration = Math.max(2, wordCount / wordsPerSec);

  const fold = {
    id: foldId,
    insertedAt: currentTime,
    resumeAt: next.start,
    durationSec: estDuration,
    userQuestion: question,
    answer,
    squiggle,
  };
  meta.folds.push(fold);
  await writeMeta(meta);

  return NextResponse.json({
    foldId,
    audioUrl: `/api/episode/${id}/fold/${foldId}`,
    resumeAt: next.start,
    insertedAt: currentTime,
    userQuestion: question,
    answer,
    squiggle,
  });
}
