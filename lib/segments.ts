import type { Segment } from "./storage";

export function findCurrentSegmentIndex(segments: Segment[], t: number): number {
  for (let i = 0; i < segments.length; i++) {
    if (t >= segments[i].start && t < segments[i].end) return i;
  }
  return Math.max(0, segments.findIndex((s) => s.start > t) - 1);
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"'])/g)
    .map((s) => s.trim())
    .filter(Boolean);
}
