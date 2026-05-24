# Interactive Podcast

Talk to any podcast. Upload an MP3, clone the host's voice from a 10–15 second sample, and then interrupt playback at any time to ask a question — the host answers in their own voice and bridges seamlessly back into the recording.

This is an open-source reimplementation of a prototype that demonstrated a "fold" technique: when you interrupt, an LLM writes a short answer that ends with a verbal hand-off into the next real segment, then ElevenLabs request stitching synthesizes it so the prosody matches the upcoming real audio. The result is a near-invisible join between AI speech and the original recording.

## What it does

1. **Upload** an MP3 episode.
2. **Pick** a 10–15s window where the host is talking cleanly — that's the voice-clone sample (ElevenLabs Instant Voice Clone).
3. **Transcribe** the episode with Whisper (segments with timestamps).
4. **Play** the episode like a normal audio player.
5. **Hold to interrupt** at any moment. Your question is transcribed, GPT writes a host-voiced answer that bridges into the next segment, ElevenLabs synthesizes it with `previous_text` / `next_text` stitching for prosody continuity, and playback resumes at the start of the next segment.
6. The progress bar shows **orange** for played original audio, **yellow squiggles** for AI folds, and **gray** for unplayed. Squiggle amplitude = cosine distance between each answer sentence and the corresponding part of the next real segment, so curvier = bigger semantic divergence from what the host actually said.

There is intentionally **no RAG**. For a typical episode (under ~15 minutes) the whole transcript fits in context.

## Setup

```bash
cp .env.example .env.local
# fill in OPENAI_API_KEY and ELEVENLABS_API_KEY
npm install
npm run dev
```

Open http://localhost:3000.

### Requirements

- **ElevenLabs paid plan (Starter or higher).** Instant Voice Cloning is not available on the free tier — `/v1/voices/add` returns `paid_plan_required`. The Starter plan ($5/mo at time of writing) is enough.
- **OpenAI API access** for Whisper, chat, and embeddings.

### Environment

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY` | Whisper transcription, GPT chat, embeddings |
| `ELEVENLABS_API_KEY` | Instant Voice Clone + TTS with request stitching. Requires a paid ElevenLabs plan. |
| `OPENAI_CHAT_MODEL` | Optional. Defaults to `gpt-5`; falls back to `gpt-4o` if the model isn't accessible |

## Pipeline

```
MP3
 │
 ├─► 10–15s clip ──► ElevenLabs IVC ────► voice_id
 │
 └─► Whisper ──► segments [{start, end, text}, …]

play ──► hold ──► record question
                  │
                  ├─► Whisper (STT) ──► question text
                  ├─► GPT (next_segment in prompt) ──► answer text ending in bridge
                  ├─► ElevenLabs TTS(voice_id, previous_text, next_text) ──► fold audio
                  └─► embeddings(answer sentences) vs embeddings(next segment sentences)
                                                              ──► squiggle deltas

play fold audio ──► resume original at next_segment.start
```

## Project layout

```
app/
  page.tsx                       — 3-step UI shell
  api/
    upload/route.ts              — POST mp3, returns episode id
    clone-voice/route.ts         — POST wav clip, returns voice_id
    transcribe/route.ts          — POST id, returns Whisper segments
    turn/route.ts                — POST id + user webm + currentTime
                                   returns fold audio URL + squiggle
    episode/[id]/route.ts        — GET metadata
    episode/[id]/audio/route.ts  — range-streams the source mp3
    episode/[id]/fold/[foldId]/route.ts — streams a generated fold mp3
components/
  Uploader.tsx                   — drop-MP3 control
  ClipSelector.tsx               — canvas waveform, drag/select 10–15s
  Player.tsx                     — playback, hold-to-speak, progress bar with squiggles
lib/
  storage.ts                     — disk-backed episode store (data/episodes/{id})
  openai.ts                      — Whisper, chat, embeddings, cosine
  elevenlabs.ts                  — IVC + TTS w/ previous_text/next_text
  segments.ts                    — sentence split, current-segment lookup
  wav.ts                         — client-side WAV encoding (no ffmpeg dep)
```

## Notes & limits

- The voice clone uses ElevenLabs' Instant Voice Clone (IVC). For higher quality, swap in Professional Voice Cloning.
- Voice clips you upload to ElevenLabs are subject to their terms — only clone voices you have permission to clone.
- Fold audio is saved to `data/episodes/{id}/fold-{foldId}.mp3` so you can review the conversation; clear `data/` to reset.
- The squiggle assumes the answer divides evenly in time per sentence. Good enough for visualization; for true alignment, use ElevenLabs alignment API and resample.

## License

MIT.
