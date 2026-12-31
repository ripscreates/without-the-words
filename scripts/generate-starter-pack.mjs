#!/usr/bin/env node
/**
 * Generate the cleared 5-language starter pack (Japanese, Korean, Hindi, Spanish, French)
 * with SHA-256 provenance, Verbatim vs. Smart transcripts, calibrated 3-channel ablation,
 * Expressive S2S English translation, Flat neutral English baseline, and plain-language notes.
 *
 * Outputs:
 *   public/assets/clips/<id>.wav
 *   public/assets/clips/<id>-expressive-en.wav
 *   public/assets/clips/<id>-flat-en.wav
 *   public/assets/clips/manifest.json
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MODELS,
  createGeminiClient,
  explainTranscriptGap,
  scoreChannelAblation,
  synthesizeSpeech,
  transcribeVerbatimAndSmart,
  translateFlatBaseline,
  translateSpeechExpressive
} from '../lib/gemini-pipeline.js';
import { STANCE_MAP, STARTER_CLIPS } from '../lib/starter-scripts.js';
import { parseWav } from '../lib/wav-utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIPS_DIR = path.join(__dirname, '..', 'public', 'assets', 'clips');
const MANIFEST_PATH = path.join(CLIPS_DIR, 'manifest.json');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

async function processClip(ai, clip, { force = false } = {}) {
  const stanceMeta = STANCE_MAP[clip.targetStance];
  console.log(`\n=== Generating ${clip.id} (${clip.languageName} · ${stanceMeta.label}) ===`);

  // 1. Synthesize (or reuse) source multilingual clip
  const sourceWavPath = path.join(CLIPS_DIR, `${clip.id}.wav`);
  let sourceBuf = force ? null : await readFileIfExists(sourceWavPath);
  if (sourceBuf) {
    console.log(`  1/5 Reusing existing ${clip.id}.wav (${sourceBuf.length} bytes)`);
  } else {
    console.log('  1/5 Synthesizing expressive source audio...');
    const tts = await synthesizeSpeech(ai, {
      text: clip.script,
      style: clip.ttsStyle,
      voice: clip.voice,
      language: clip.languageCode
    });
    sourceBuf = tts.buffer;
    await fs.writeFile(sourceWavPath, sourceBuf);
    console.log(`      Saved ${clip.id}.wav via ${tts.model}`);
  }
  const wavMeta = parseWav(sourceBuf);
  const sourceSha256 = sha256(sourceBuf);
  console.log(`      Audio: ${wavMeta.durationSec.toFixed(2)}s, sha256=${sourceSha256.slice(0, 12)}`);

  // 2. Transcribe Verbatim + Smart
  console.log('  2/5 Running Verbatim vs. Smart transcription...');
  const audioBase64 = sourceBuf.toString('base64');
  const transcription = await transcribeVerbatimAndSmart(ai, {
    audioBase64,
    mimeType: 'audio/wav',
    languageCode: clip.languageCode
  });
  console.log(`      verbatim: "${transcription.verbatimText}"`);
  console.log(`      smart:    "${transcription.smartText}"`);

  // 3. Calibrated 3-channel ablation
  console.log('  3/5 Scoring calibrated channel ablation (Text-Only vs. Audio-Only vs. Both)...');
  const ablation = await scoreChannelAblation(ai, {
    audioBase64,
    mimeType: 'audio/wav',
    smartTranscript: transcription.smartText || clip.script
  });
  console.log(
    `      Text=${ablation.textOnly.choice} (${Math.round(ablation.textOnly.confidence * 100)}%) | ` +
    `Audio=${ablation.audioOnly.choice} (${Math.round(ablation.audioOnly.confidence * 100)}%) | ` +
    `Gap=${ablation.transcriptGapPct}%`
  );

  // 4. Expressive S2S vs Flat English translations
  console.log('  4/5 Generating Expressive S2S vs. Flat English translations...');
  const expPath = path.join(CLIPS_DIR, `${clip.id}-expressive-en.wav`);
  const existingExpBuf = force ? null : await readFileIfExists(expPath);
  let expressiveInfo = { ok: false, audioUrl: null, translatedText: '' };
  if (existingExpBuf) {
    expressiveInfo = {
      ok: true,
      audioUrl: `/assets/clips/${clip.id}-expressive-en.wav`,
      sha256: sha256(existingExpBuf),
      translatedText: clip.englishGloss
    };
    console.log(`      Reusing existing expressive translation (${existingExpBuf.length} bytes)`);
  } else {
    try {
      const exp = await translateSpeechExpressive(ai, {
        wavBuffer: sourceBuf,
        targetLanguageCode: 'en'
      });
      await fs.writeFile(expPath, exp.wavBuffer);
      expressiveInfo = {
        ok: true,
        audioUrl: `/assets/clips/${clip.id}-expressive-en.wav`,
        sha256: sha256(exp.wavBuffer),
        translatedText: exp.translatedText || clip.englishGloss
      };
      console.log(`      Expressive saved (${exp.wavBuffer.length} bytes): "${expressiveInfo.translatedText}"`);
    } catch (err) {
      console.warn(`      Expressive translation warning for ${clip.id}:`, err?.message || err);
      expressiveInfo.error = err?.message || 'Expressive translation failed during build.';
    }
  }

  const flatPath = path.join(CLIPS_DIR, `${clip.id}-flat-en.wav`);
  const existingFlatBuf = force ? null : await readFileIfExists(flatPath);
  let flatInfo = { ok: false, audioUrl: null, translatedText: clip.englishGloss };
  if (existingFlatBuf) {
    flatInfo = {
      ok: true,
      audioUrl: `/assets/clips/${clip.id}-flat-en.wav`,
      sha256: sha256(existingFlatBuf),
      translatedText: clip.englishGloss
    };
    console.log(`      Reusing existing flat baseline (${existingFlatBuf.length} bytes)`);
  } else {
    try {
      const flat = await translateFlatBaseline(ai, {
        smartTranscript: transcription.smartText || clip.script,
        targetLanguageName: 'English',
        targetLocale: 'en-US'
      });
      await fs.writeFile(flatPath, flat.wavBuffer);
      flatInfo = {
        ok: true,
        audioUrl: `/assets/clips/${clip.id}-flat-en.wav`,
        sha256: sha256(flat.wavBuffer),
        translatedText: flat.flatText
      };
      console.log(`      Flat baseline saved (${flat.wavBuffer.length} bytes): "${flatInfo.translatedText}"`);
    } catch (err) {
      console.warn(`      Flat baseline warning for ${clip.id}:`, err?.message || err);
      flatInfo.error = err?.message || 'Flat baseline failed during build.';
    }
  }

  // 5. Plain-language + ELI5 summary
  console.log('  5/5 Generating research & ELI5 takeaways...');
  const explanation = await explainTranscriptGap(ai, {
    languageName: clip.languageName,
    smartTranscript: transcription.smartText,
    verbatimTranscript: transcription.verbatimText,
    ablation,
    targetStanceLabel: stanceMeta.label
  });

  return {
    id: clip.id,
    languageCode: clip.languageCode,
    langTag: clip.langTag,
    languageName: clip.languageName,
    nativeLanguageName: clip.nativeLanguageName,
    targetStance: clip.targetStance,
    targetStanceLabel: stanceMeta.label,
    voice: clip.voice,
    highGapFocus: clip.highGapFocus,
    script: clip.script,
    romanization: clip.romanization,
    englishGloss: clip.englishGloss,
    designNote: clip.designNote,
    audioUrl: `/assets/clips/${clip.id}.wav`,
    durationSec: Number(wavMeta.durationSec.toFixed(2)),
    sha256: sourceSha256,
    transcription,
    ablation,
    translations: {
      expressive: expressiveInfo,
      flat: flatInfo
    },
    explanation
  };
}

async function saveManifest(existingById) {
  const orderedClips = STARTER_CLIPS.map((c) => existingById.get(c.id)).filter(Boolean);
  const manifest = {
    generatedAt: new Date().toISOString(),
    models: MODELS,
    provenanceNote:
      'All starter clips are freshly synthesized, cleared audio generated exclusively for Without the Words. No participant recordings or IRB study stimuli are included.',
    clips: orderedClips
  };
  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return orderedClips.length;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const filterArg = args.filter((a) => !a.startsWith('--'));
  const selectedClips = filterArg.length > 0
    ? STARTER_CLIPS.filter((c) => filterArg.includes(c.id))
    : STARTER_CLIPS;

  if (selectedClips.length === 0) {
    throw new Error(`No matching clip IDs found for: ${filterArg.join(', ')}`);
  }

  await fs.mkdir(CLIPS_DIR, { recursive: true });
  const ai = createGeminiClient();

  const existingById = new Map();
  try {
    const oldRaw = await fs.readFile(MANIFEST_PATH, 'utf8');
    const oldManifest = JSON.parse(oldRaw);
    for (const entry of oldManifest.clips || []) {
      existingById.set(entry.id, entry);
    }
  } catch {
    // first run
  }

  for (const clip of selectedClips) {
    const result = await processClip(ai, clip, { force });
    existingById.set(clip.id, result);
    const savedCount = await saveManifest(existingById);
    console.log(`  Saved manifest.json (${savedCount}/${STARTER_CLIPS.length} clips)`);
  }

  console.log(`\nDone! Saved ${existingById.size} clips to ${MANIFEST_PATH}`);
}

main().catch((err) => {
  console.error('\nStarter pack generation failed:', err?.body || err?.message || err);
  process.exit(1);
});
