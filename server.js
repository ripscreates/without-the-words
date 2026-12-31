import express from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGeminiClient,
  explainTranscriptGap,
  scoreChannelAblation,
  transcribeVerbatimAndSmart,
  translateFlatBaseline,
  translateSpeechExpressive
} from './lib/gemini-pipeline.js';
import { LANGUAGES, STANCES, TRANSLATION_TARGETS } from './lib/starter-scripts.js';
import { parseWav } from './lib/wav-utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'assets', 'clips', 'manifest.json');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// In-memory upload only — zero disk persistence for visitor audio.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB max
});

// Simple per-IP sliding-window rate limiter for live API routes.
const rateBuckets = new Map();
function rateLimit(maxRequests = 20, windowMs = 10 * 60 * 1000) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (rateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res.status(429).json({
        error: 'Rate limit reached for live audio analysis. Please wait a few minutes or explore the curated 5-language pack.'
      });
    }
    recent.push(now);
    rateBuckets.set(ip, recent);
    next();
  };
}

// Explicit server-side killswitch for Live Voice Studio (defaults to OFF).
// Requires BOTH LIVE_STUDIO_ENABLED=true AND GEMINI_API_KEY to accept live requests.
const LIVE_STUDIO_DAILY_CAP = Math.max(1, Number(process.env.LIVE_STUDIO_DAILY_CAP || 50));
let dailyCounter = { date: new Date().toISOString().slice(0, 10), count: 0 };

function isLiveStudioEnabled() {
  return process.env.LIVE_STUDIO_ENABLED === 'true' && Boolean(process.env.GEMINI_API_KEY);
}

function consumeDailyBudget() {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyCounter.date !== today) {
    dailyCounter = { date: today, count: 0 };
  }
  if (dailyCounter.count >= LIVE_STUDIO_DAILY_CAP) {
    return false;
  }
  dailyCounter.count += 1;
  return true;
}

const TARGET_LOCALE_MAP = {
  en: { name: 'English', locale: 'en-US' },
  ja: { name: 'Japanese', locale: 'ja-JP' },
  ko: { name: 'Korean', locale: 'ko-KR' },
  hi: { name: 'Hindi', locale: 'hi-IN' },
  es: { name: 'Spanish', locale: 'es-MX' },
  fr: { name: 'French', locale: 'fr-FR' }
};

async function readManifestSafe() {
  try {
    const raw = await fs.readFile(MANIFEST_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

app.get('/api/health', async (_req, res) => {
  const manifest = await readManifestSafe();
  res.json({
    ok: true,
    liveStudioConfigured: isLiveStudioEnabled(),
    liveStudioSwitch: process.env.LIVE_STUDIO_ENABLED === 'true',
    packReady: Boolean(manifest?.clips?.length),
    clipCount: manifest?.clips?.length ?? 0
  });
});

app.get('/api/pack', async (_req, res) => {
  const manifest = await readManifestSafe();
  res.json({
    stances: STANCES,
    languages: LANGUAGES,
    translationTargets: TRANSLATION_TARGETS,
    liveStudioConfigured: isLiveStudioEnabled(),
    packReady: Boolean(manifest?.clips?.length),
    generatedAt: manifest?.generatedAt ?? null,
    clips: manifest?.clips ?? []
  });
});

/**
 * Live Studio Step 1: Analyze user-recorded or uploaded WAV clip.
 * Runs verbatim vs. smart transcription + calibrated 3-channel ablation + plain-language explanation.
 * Audio stays strictly in memory and is discarded immediately after the response.
 */
app.post('/api/analyze', rateLimit(20, 10 * 60 * 1000), upload.single('audio'), async (req, res) => {
  try {
    if (!isLiveStudioEnabled()) {
      return res.status(503).json({
        error: 'Live Voice Studio is currently switched off by the lab host. Explore all 10 clips in the 5-Language Lab above.'
      });
    }
    if (!consumeDailyBudget()) {
      return res.status(429).json({
        error: 'Live Voice Studio has reached today’s safety cap. All 10 clips in the 5-Language Lab remain open and instant.'
      });
    }
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Please record or attach a 16-bit PCM WAV clip (max 15 seconds, 5 MB).' });
    }

    const wavInfo = parseWav(req.file.buffer);
    if (wavInfo.durationSec < 0.4) {
      return res.status(400).json({ error: 'Clip is too short (< 0.4 s). Please record at least one short sentence.' });
    }
    if (wavInfo.durationSec > 18) {
      return res.status(400).json({ error: 'Clip exceeds the 15-second live demo cap. Please keep it brief.' });
    }

    const ai = createGeminiClient();
    const audioBase64 = req.file.buffer.toString('base64');
    const sourceLanguageHint = typeof req.body?.languageCode === 'string' && req.body.languageCode !== 'auto'
      ? req.body.languageCode
      : undefined;

    const transcription = await transcribeVerbatimAndSmart(ai, {
      audioBase64,
      mimeType: 'audio/wav',
      languageCode: sourceLanguageHint
    });

    const ablation = await scoreChannelAblation(ai, {
      audioBase64,
      mimeType: 'audio/wav',
      smartTranscript: transcription.smartText || transcription.verbatimText
    });

    const explanation = await explainTranscriptGap(ai, {
      languageName: sourceLanguageHint || 'Spoken audio',
      smartTranscript: transcription.smartText,
      verbatimTranscript: transcription.verbatimText,
      ablation
    });

    res.json({
      durationSec: Number(wavInfo.durationSec.toFixed(2)),
      transcription,
      ablation,
      explanation
    });
  } catch (err) {
    console.error('[api/analyze]', err);
    res.status(500).json({
      error: err?.message || 'Could not analyze audio right now. Please try a short clear WAV recording.'
    });
  }
});

/**
 * Live Studio Step 2: Compare Expressive S2S Translation vs. Flat Text-Pipeline Translation.
 */
app.post('/api/translate-compare', rateLimit(15, 10 * 60 * 1000), upload.single('audio'), async (req, res) => {
  try {
    if (!isLiveStudioEnabled()) {
      return res.status(503).json({
        error: 'Live Voice Studio is currently switched off by the lab host. Explore all 10 clips in the 5-Language Lab above.'
      });
    }
    if (!consumeDailyBudget()) {
      return res.status(429).json({
        error: 'Live Voice Studio has reached today’s safety cap. All 10 clips in the 5-Language Lab remain open and instant.'
      });
    }
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing audio clip for translation comparison.' });
    }

    const wavInfo = parseWav(req.file.buffer);
    if (wavInfo.durationSec > 18) {
      return res.status(400).json({ error: 'Clip exceeds the 15-second live demo cap.' });
    }

    const targetCode = String(req.body?.targetLanguage || 'en').slice(0, 5);
    const targetMeta = TARGET_LOCALE_MAP[targetCode] || TARGET_LOCALE_MAP.en;
    const smartTranscript = typeof req.body?.smartTranscript === 'string' ? req.body.smartTranscript.trim() : '';

    const ai = createGeminiClient();
    const effectiveTranscript = smartTranscript || (
      await transcribeVerbatimAndSmart(ai, {
        audioBase64: req.file.buffer.toString('base64'),
        mimeType: 'audio/wav'
      })
    ).smartText;

    const [expressiveResult, flatResult] = await Promise.allSettled([
      translateSpeechExpressive(ai, {
        wavBuffer: req.file.buffer,
        targetLanguageCode: targetCode
      }),
      translateFlatBaseline(ai, {
        smartTranscript: effectiveTranscript,
        targetLanguageName: targetMeta.name,
        targetLocale: targetMeta.locale
      })
    ]);

    const expressive = expressiveResult.status === 'fulfilled'
      ? {
          ok: true,
          audioBase64: expressiveResult.value.wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
          translatedText: expressiveResult.value.translatedText
        }
      : {
          ok: false,
          error: expressiveResult.reason?.message || 'Expressive translation unavailable for this clip.'
        };

    const flat = flatResult.status === 'fulfilled'
      ? {
          ok: true,
          audioBase64: flatResult.value.wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
          translatedText: flatResult.value.flatText
        }
      : {
          ok: false,
          error: flatResult.reason?.message || 'Flat translation baseline unavailable.'
        };

    res.json({
      targetLanguage: targetCode,
      targetLanguageName: targetMeta.name,
      expressive,
      flat
    });
  } catch (err) {
    console.error('[api/translate-compare]', err);
    res.status(500).json({
      error: err?.message || 'Could not run translation comparison right now.'
    });
  }
});

// Serve static frontend files
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Audio clip is too large (5 MB limit).' });
  }
  console.error('[server error]', err);
  res.status(500).json({ error: 'Unexpected server error.' });
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Without the Words listening on http://localhost:${port}`);
});
