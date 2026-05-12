import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.join(process.cwd(), "data", "episodes");

export type Segment = {
  id: number;
  start: number;
  end: number;
  text: string;
};

export type Fold = {
  id: string;
  insertedAt: number;
  resumeAt: number;
  durationSec: number;
  userQuestion: string;
  answer: string;
  squiggle: number[];
};

export type EpisodeMeta = {
  id: string;
  filename: string;
  durationSec?: number;
  voiceId?: string;
  cloneClip?: { startSec: number; endSec: number };
  transcript?: { language: string; text: string; segments: Segment[] };
  folds: Fold[];
  createdAt: number;
};

export async function newEpisodeId(): Promise<string> {
  return crypto.randomBytes(6).toString("hex");
}

function dirFor(id: string) {
  return path.join(ROOT, id);
}

export async function ensureEpisodeDir(id: string) {
  await fs.mkdir(dirFor(id), { recursive: true });
}

export function audioPath(id: string) {
  return path.join(dirFor(id), "audio.mp3");
}

export function clipPath(id: string) {
  return path.join(dirFor(id), "clone-clip.wav");
}

export function foldAudioPath(id: string, foldId: string) {
  return path.join(dirFor(id), `fold-${foldId}.mp3`);
}

export async function readMeta(id: string): Promise<EpisodeMeta> {
  const raw = await fs.readFile(path.join(dirFor(id), "meta.json"), "utf8");
  return JSON.parse(raw);
}

export async function writeMeta(meta: EpisodeMeta) {
  await ensureEpisodeDir(meta.id);
  await fs.writeFile(
    path.join(dirFor(meta.id), "meta.json"),
    JSON.stringify(meta, null, 2)
  );
}

export async function updateMeta(
  id: string,
  patch: (m: EpisodeMeta) => EpisodeMeta | Promise<EpisodeMeta>
) {
  const cur = await readMeta(id);
  const next = await patch(cur);
  await writeMeta(next);
  return next;
}
