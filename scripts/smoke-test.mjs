#!/usr/bin/env node
/**
 * Day 1 Gemini API smoke test.
 * Verifies all 5 models used by Without the Words:
 * 1. gemini-3.8-flash-tts
 * 2. gemini-transcribe-1 (verbatim + smart)
 * 3. gemini-decision-2 (3-channel ablation)
 * 4. gemini-4-live-translate (expressive S2S)
 * 5. gemini-helium (plain-language explainer)
 */

import {
  MODELS,
  createGeminiClient,
  explainTranscriptGap,
  scoreChannelAblation,
  synthesizeSpeech,
  transcribeVerbatimAndSmart,
  translateSpeechExpressive
} from '../lib/gemini-pipeline.js';
import { STARTER_CLIPS } from '../lib/starter-scripts.js';
import { parseWav } from '../lib/wav-utils.js';

async function main() {
  const ai = createGeminiClient();
  const sample = STARTER_CLIPS[0]; // ja-hesitant
  console.log(`Running Gemini API smoke test on sample "${sample.id}" (${sample.languageName})...\n`);

  // 1. TTS
  console.log(`[1/5] Testing ${MODELS.tts}...`);
  const tts = await synthesizeSpeech(ai, {
    text: sample.script,
    style: sample.ttsStyle,
    voice: sample.voice,
    language: sample.languageCode
  });
  const wavMeta = parseWav(tts.buffer);
  console.log(`  PASS: ${tts.buffer.length} bytes WAV (${wavMeta.sampleRate} Hz, ${wavMeta.durationSec.toFixed(2)}s)\n`);

  // 2. Transcribe verbatim + smart
  console.log(`[2/5] Testing ${MODELS.transcribe} (verbatim + smart)...`);
  const audioBase64 = tts.buffer.toString('base64');
  const tr = await transcribeVerbatimAndSmart(ai, {
    audioBase64,
    mimeType: 'audio/wav',
    languageCode: sample.languageCode
  });
  console.log(`  PASS: verbatim="${tr.verbatimText}" | smart="${tr.smartText}" | wordTimestamps=${tr.words.length}\n`);

  // 3. Decisions 3-channel ablation
  console.log(`[3/5] Testing ${MODELS.decision} (3-channel ablation)...`);
  const ablation = await scoreChannelAblation(ai, {
    audioBase64,
    mimeType: 'audio/wav',
    smartTranscript: tr.smartText || sample.script
  });
  console.log(
    `  PASS: textOnly=${ablation.textOnly.choice} (${Math.round(ablation.textOnly.confidence * 100)}%) | ` +
    `audioOnly=${ablation.audioOnly.choice} (${Math.round(ablation.audioOnly.confidence * 100)}%) | ` +
    `TranscriptGap=${ablation.transcriptGapPct}%\n`
  );

  // 4. Live Translate
  console.log(`[4/5] Testing ${MODELS.liveTranslate} (expressive S2S -> English)...`);
  const translated = await translateSpeechExpressive(ai, {
    wavBuffer: tts.buffer,
    targetLanguageCode: 'en'
  });
  const trWavMeta = parseWav(translated.wavBuffer);
  console.log(`  PASS: ${translated.wavBuffer.length} bytes WAV (${trWavMeta.durationSec.toFixed(2)}s) | text="${translated.translatedText}"\n`);

  // 5. Helium explanation
  console.log(`[5/5] Testing ${MODELS.text} (research + ELI5 explainer)...`);
  const explanation = await explainTranscriptGap(ai, {
    languageName: sample.languageName,
    smartTranscript: tr.smartText,
    verbatimTranscript: tr.verbatimText,
    ablation,
    targetStanceLabel: 'Hesitant / Uncertain'
  });
  console.log(`  PASS: research="${explanation.researchSummary}"\n        eli5="${explanation.eli5Summary}"\n`);
  console.log('All 5 Gemini API checks PASSED!');
}

main().catch((err) => {
  console.error('\nSmoke test failed:', err?.body || err?.message || err);
  process.exit(1);
});
