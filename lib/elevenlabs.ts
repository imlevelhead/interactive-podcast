const BASE = "https://api.elevenlabs.io/v1";

function key() {
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY not set");
  return k;
}

export async function cloneVoiceFromWav(
  name: string,
  wavBuf: Buffer
): Promise<string> {
  const form = new FormData();
  form.append("name", name);
  form.append("description", "Cloned by interactive-podcast");
  form.append(
    "files",
    new Blob([new Uint8Array(wavBuf)], { type: "audio/wav" }),
    "sample.wav"
  );

  const res = await fetch(`${BASE}/voices/add`, {
    method: "POST",
    headers: { "xi-api-key": key() },
    body: form,
  });
  if (!res.ok) throw new Error(`ElevenLabs clone failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { voice_id: string };
  return json.voice_id;
}

export async function tts(opts: {
  voiceId: string;
  text: string;
  previousText?: string;
  nextText?: string;
  modelId?: string;
}): Promise<Buffer> {
  const body = {
    text: opts.text,
    model_id: opts.modelId ?? "eleven_multilingual_v2",
    previous_text: opts.previousText,
    next_text: opts.nextText,
    voice_settings: { stability: 0.5, similarity_boost: 0.85, style: 0.0 },
  };

  const res = await fetch(`${BASE}/text-to-speech/${opts.voiceId}`, {
    method: "POST",
    headers: {
      "xi-api-key": key(),
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS failed: ${res.status} ${await res.text()}`);
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}
