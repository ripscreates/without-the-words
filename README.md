# Without the Words

**What survives in a voice when you don’t know the language — and what dies when AI flattens speech to text?**

An interactive Research4Humans Sound & Speech Lab prototype built for the **Google DeepMind: Build the Future with the Gemini API** global hackathon.

## The Three Acts

1. **Act 1 — Blind Listening (5 Languages):** Pick a language you do not speak (**Japanese, Korean, Hindi, Spanish, or French**) and listen to short, cleared expressive clips. Guess the speaker’s pragmatic stance (*Hesitant / Uncertain*, *Polite Refusal*, *Playful Skepticism*, *Urgent Warning*, or *Warm Reassurance*) from delivery alone.
2. **Act 2 — The Transcript Gap Reveal:** Compare your ear against a controlled 3-channel ablation (**Cleaned Transcript Only** vs. **Raw Audio Only** vs. **Audio + Transcript**), alongside a **Verbatim vs. Smart** transcription diff showing what text cleanup strips away. Quantifies the divergence using Total Variation Distance (`0–100%`).
3. **Act 3 — What Survives Translation? + Live Voice Studio:** Hear a flat text-pipeline translation (`cleaned text → translate → neutral TTS`) side by side against expressive speech-to-speech translation that preserves speaker cadence — then test your own 10-second voice clip in Live Studio.

## Gemini API Integration (~200 words)

*Without the Words* orchestrates five specialized Gemini API capabilities via `@google/genai` (`v1beta`):

- **`gemini-3.8-flash-tts`** synthesizes the 10 cleared multilingual starter clips using `speech_metadata` style annotations (creating controlled wording-vs.-prosody contrasts across Japanese, Korean, Hindi, Spanish, and French) and renders the neutral-voice baseline for Act 3.
- **`gemini-transcribe-1`** transcribes each clip twice — in `verbatim` mode (with word-level timestamps preserving hesitations and pauses) and `smart` mode — to surface exactly which paralinguistic cues standard cleanup erases.
- **`gemini-decision-2` (Decisions API)** runs calibrated zero-output-token `choice`, `noul`, and `score` evaluations over **Cleaned Transcript Only**, **Raw Audio Only**, and **Audio + Transcript**. From the calibrated stance distributions we compute the **Transcript Gap Score** (Total Variation Distance).
- **`gemini-4-live-translate` (`BidiGenerateContent`)** streams 16 kHz PCM audio for real-time speech-to-speech translation with instant speaker voice preservation, letting listeners compare whether irony, hesitation, or warmth survives crossing languages.
- **`gemini-helium`** translates the flat baseline text and generates concise research and "Explain like I’m 5" summaries of what shifted between words and delivery.

## Privacy & Research Ethics Guardrails

- Educational prototype only — **not** a recruiting research study and **not** an emotion or lie detector.
- Cleanly separated from Research4Humans Cue Lens IRB review materials and RAVDESS stimuli; all starter clips are freshly synthesized original scripts with SHA-256 hashes in `public/assets/clips/manifest.json`.
- Zero accounts, zero login walls, explicit opt-in microphone capture, and zero server-side storage of visitor audio.

## Live Voice Studio Killswitch & Safety Cap

Live Voice Studio is **switched OFF by default** (`LIVE_STUDIO_ENABLED=false`) so public deployments stay quota-safe between demo sessions while the 10-clip 5-Language Lab works instantly with zero API calls.

- **Enable Live Studio:** Set `LIVE_STUDIO_ENABLED=true` (alongside `GEMINI_API_KEY` mounted securely via Secret Manager on an upgraded Cloud Run service, or in your local shell).
- **Instant Killswitch:** Set `LIVE_STUDIO_ENABLED=false` to immediately block `/api/analyze` and `/api/translate-compare` (`503`) without deleting your secret.
- **Daily Safety Cap:** Controlled by `LIVE_STUDIO_DAILY_CAP` (default `50` live requests/day) on top of per-IP rate limiting.

## Research Notes

- [`docs/cross-language-lexical-leakage.md`](docs/cross-language-lexical-leakage.md) — Taxonomy of cross-linguistically transparent words (cognates, modern loanwords, universal interjections, sound symbolism) and methods citations for screening blind prosody stimuli.

## Local Development

```bash
bun install        # or: npm install
export GEMINI_API_KEY="your-key"
export LIVE_STUDIO_ENABLED=true   # optional: enable Live Studio locally
npm run smoke-test                # verify all 5 Gemini API models
npm run generate-pack             # generate the 5-language curated starter pack
npm start                         # serves on http://localhost:8080
```
