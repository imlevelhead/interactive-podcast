# Contributing

Thanks for considering a contribution. This is a small project — keep changes focused and the bar is "does this make the demo better or more reliable for someone trying the repo for the first time."

## Getting set up

```bash
git clone git@github.com:imlevelhead/interactive-podcast.git
cd interactive-podcast
cp .env.example .env.local   # fill in OPENAI_API_KEY and ELEVENLABS_API_KEY
npm install
npm run dev
```

See the README's **Requirements** section for the ElevenLabs plan requirement (Instant Voice Clone is paid-only).

## Workflow

1. Open an issue first if the change is non-trivial — saves you from building something that won't land.
2. Branch off `main`. One branch per change.
3. Open a PR. Keep the title short; use the body for the "why".
4. CI (typecheck + build) must pass before merge.
5. PRs are squash-merged into `main`. Your branch commit history can be messy; the squash message is what lands.

## What we're looking for

- Bug fixes — especially around the fold pipeline (transcribe → bridge → stitch → resume).
- Reliability improvements (e.g., better Whisper retry behavior, audio cleanup).
- UX polish on the player and upload flow.
- Better docs and examples.

## What to avoid

- Adding new infrastructure (databases, queues, auth) before the core demo is solid. Disk storage is intentional.
- Reformatting unrelated files in a feature PR — keep diffs reviewable.
- Adding dependencies for things a few lines of code can do.

## Code style

- TypeScript everywhere.
- `npx tsc --noEmit` must be clean.
- Prefer editing existing files over creating new ones.
- No comments explaining *what* code does — well-named identifiers cover that. Comments are for *why* something non-obvious is the way it is.

## Reporting bugs

Include:
- What you tried (the MP3 length / format helps for transcription bugs).
- What you expected.
- What happened (browser console + terminal logs).
- Whether you're on a free or paid ElevenLabs plan if it relates to voice cloning.
