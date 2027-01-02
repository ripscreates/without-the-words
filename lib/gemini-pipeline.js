/**
 * Gemini API pipeline for "Without the Words" + Transcript Gap Engine.
 *
 * Uses current SDK (@google/genai >= 3.11.0) with v1beta endpoints:
 * - gemini-3.8-flash-tts      : Expressive & neutral speech synthesis (Interactions API)
 * - gemini-transcribe-1       : Verbatim (word timestamps) vs. Smart transcription (Interactions API)
 * - gemini-decision-2         : Calibrated multimodal channel ablation (Decisions API)
 * - gemini-4-live-translate   : Expressive speech-to-speech translation (BidiGenerateContent WS)
 * - gemini-helium             : Plain-language & ELI5 synthesis + flat text translation
 */

import { GoogleGenAI } from '@google/genai';
import WebSocket from 'ws';
import { STANCES, STANCE_MAP } from './starter-scripts.js';
import { concatNonEmptyPcm, pcmToWav, wavToMonoPcm } from './wav-utils.js';

export const MODELS = {
  tts: 'gemini-3.8-flash-tts',
  ttsLite: 'gemini-3.8-flash-lite-tts',
  transcribe: 'gemini-transcribe-1',
  decision: 'gemini-decision-2',
  liveTranslate: 'gemini-4-live-translate',
  text: 'gemini-helium',
  textFallback: 'gemini-3.5-flash-lite'
};

export function createGeminiClient(apiKey = process.env.GEMINI_API_KEY) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta', timeout: 120_000 }
  });
}

function buildStanceCriteria() {
  const criteria = {};
  for (const stance of STANCES) {
    criteria[stance.id] = stance.rubric;
  }
  return criteria;
}

/**
 * Total Variation Distance between two probability distributions over stance IDs.
 * Returns a 0..1 score (0 = identical distributions, 1 = complete disagreement).
 */
export function computeTranscriptGap(audioProbs = {}, textProbs = {}) {
  let l1 = 0;
  for (const stance of STANCES) {
    const pAudio = Number(audioProbs[stance.id] ?? 0);
    const pText = Number(textProbs[stance.id] ?? 0);
    l1 += Math.abs(pAudio - pText);
  }
  return Math.max(0, Math.min(1, 0.5 * l1));
}

/**
 * Extract raw audio Buffer from an Interactions TTS response.
 * gemini-3.8-flash-tts unary output returns WAV (audio/wav) by default.
 */
function extractAudioFromInteraction(interaction) {
  if (interaction?.output_audio?.data) {
    return {
      buffer: Buffer.from(interaction.output_audio.data, 'base64'),
      mimeType: interaction.output_audio.mime_type || 'audio/wav'
    };
  }
  for (const step of interaction?.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const item of step.content ?? []) {
      if (item.type === 'audio' && item.data) {
        return {
          buffer: Buffer.from(item.data, 'base64'),
          mimeType: item.mime_type || 'audio/wav'
        };
      }
    }
  }
  throw new Error('No audio output returned from Gemini TTS.');
}

/**
 * Synthesize speech using gemini-3.8-flash-tts (with automatic fallback to gemini-3.8-flash-lite-tts on 429).
 */
export async function synthesizeSpeech(ai, { text, style, voice = 'Kore', language, preferLite = false }) {
  const speechEntry = language ? { voice, language } : { voice };
  const primaryModel = preferLite ? MODELS.ttsLite : MODELS.tts;
  const fallbackModel = preferLite ? MODELS.tts : MODELS.ttsLite;

  const callTts = (model) =>
    ai.interactions.create({
      model,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style
                }
              ]
            }
          ]
        }
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [speechEntry]
      }
    });

  let interaction;
  let usedModel = primaryModel;
  try {
    interaction = await callTts(primaryModel);
  } catch (err) {
    if (err?.status === 429 || err?.statusCode === 429) {
      usedModel = fallbackModel;
      interaction = await callTts(fallbackModel);
    } else {
      throw err;
    }
  }

  const { buffer, mimeType } = extractAudioFromInteraction(interaction);
  // Ensure WAV container (if raw L16 PCM was returned, wrap at 24kHz)
  if (mimeType.includes('l16') || mimeType.includes('pcm')) {
    return { buffer: pcmToWav(buffer, 24000, 1), mimeType: 'audio/wav', model: usedModel };
  }
  return { buffer, mimeType: 'audio/wav', model: usedModel };
}

function parseTimeSec(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const parsed = Number.parseFloat(val.replace(/s$/i, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/**
 * Extract word timestamps from gemini-transcribe-1 interaction steps if present.
 */
function extractWordTimestamps(interaction) {
  const words = [];
  for (const step of interaction?.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const item of step.content ?? []) {
      const text = item.text || '';
      const annotations = item.annotations || item.word_info || [];
      for (const ann of annotations) {
        const startSec = parseTimeSec(ann.start_time ?? ann.start_time_seconds ?? ann.start_offset ?? ann.start ?? 0);
        const endSec = parseTimeSec(ann.end_time ?? ann.end_time_seconds ?? ann.end_offset ?? ann.end ?? 0);
        let word = ann.word || ann.text || '';
        if (!word && typeof ann.start_index === 'number' && typeof ann.end_index === 'number' && text) {
          word = Buffer.from(text, 'utf8').subarray(ann.start_index, ann.end_index).toString('utf8');
        }
        if (word.trim()) {
          words.push({
            word: word.trim(),
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2))
          });
        }
      }
    }
  }
  return words;
}

function tokenizeForDiff(text = '') {
  const trimmed = text.trim();
  if (!trimmed) return { tokens: [], joinSpaces: true };
  const hasSpaces = /\s/.test(trimmed);
  if (hasSpaces) {
    return { tokens: trimmed.split(/\s+/).filter(Boolean), joinSpaces: true };
  }
  // Space-less scripts (e.g., Japanese): segment into word/punctuation chunks so stripped fillers isolate cleanly.
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
    const raw = [...segmenter.segment(trimmed)].map((s) => s.segment).filter(Boolean);
    const merged = [];
    for (const seg of raw) {
      if (merged.length > 0 && /^[^\p{L}\p{N}]+$/u.test(seg)) {
        merged[merged.length - 1] += seg;
      } else {
        merged.push(seg);
      }
    }
    return { tokens: merged, joinSpaces: false };
  }
  return { tokens: trimmed.split(/(?<=[、。！？])/).filter(Boolean), joinSpaces: false };
}

/**
 * Compute ordered token-level differences (via LCS) showing what smart transcription removed from verbatim.
 */
export function computeTranscriptDiff(verbatimText = '', smartText = '') {
  const normalize = (tok) => tok.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const { tokens: vTokens, joinSpaces } = tokenizeForDiff(verbatimText);
  const { tokens: sTokens } = tokenizeForDiff(smartText);

  const m = vTokens.length;
  const n = sTokens.length;
  const vNorm = vTokens.map(normalize);
  const sNorm = sTokens.map(normalize);

  // Longest Common Subsequence DP table
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (vNorm[i] && vNorm[i] === sNorm[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const keptFlags = new Array(m).fill(false);
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (vNorm[i] && vNorm[i] === sNorm[j]) {
      keptFlags[i] = true;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  const rawAnnotated = vTokens.map((tok, idx) => ({
    token: tok,
    status: keptFlags[idx] ? 'kept' : 'stripped'
  }));

  // Coalesce consecutive tokens with the same status in space-less scripts (e.g. "えっ" + "と、" -> "えっと、")
  const annotatedVerbatim = [];
  for (const item of rawAnnotated) {
    const prev = annotatedVerbatim[annotatedVerbatim.length - 1];
    if (!joinSpaces && prev && prev.status === item.status) {
      prev.token += item.token;
    } else {
      annotatedVerbatim.push({ ...item });
    }
  }

  const removedTokens = annotatedVerbatim
    .filter((item) => item.status === 'stripped' && item.token.trim())
    .map((item) => item.token);

  const pauseMarkers = (verbatimText.match(/\.\.\.|…|--|—/g) || []).length;

  return {
    verbatimText: verbatimText.trim(),
    smartText: smartText.trim(),
    removedTokens,
    pauseMarkers,
    joinSpaces,
    annotatedVerbatim
  };
}

/**
 * Run gemini-transcribe-1 in both VERBATIM (word timestamps) and SMART (cleaned) modes.
 */
export async function transcribeVerbatimAndSmart(ai, { audioBase64, mimeType = 'audio/wav', languageCode }) {
  const audioBlock = { type: 'audio', data: audioBase64, mime_type: mimeType };
  const langConfig = languageCode ? { language_codes: [languageCode] } : {};

  const [verbatimRes, smartRes] = await Promise.all([
    ai.interactions.create({
      model: MODELS.transcribe,
      input: [audioBlock],
      generation_config: {
        transcription_config: {
          mode: {
            type: 'verbatim',
            timestamp_granularities: ['word']
          },
          ...langConfig
        }
      }
    }),
    ai.interactions.create({
      model: MODELS.transcribe,
      input: [audioBlock],
      generation_config: {
        transcription_config: {
          mode: 'smart',
          ...langConfig
        }
      }
    })
  ]);

  const verbatimText = (verbatimRes.output_text || '').trim();
  const smartText = (smartRes.output_text || '').trim();
  const words = extractWordTimestamps(verbatimRes);
  const diff = computeTranscriptDiff(verbatimText, smartText);

  return {
    verbatimText,
    smartText,
    words,
    diff
  };
}

/**
 * Run calibrated 3-channel ablation using gemini-decision-2:
 * 1) Cleaned Transcript Only (what standard STT -> LLM pipelines see)
 * 2) Raw Audio Only (delivery + prosody)
 * 3) Audio + Transcript Combined
 */
export async function scoreChannelAblation(ai, { audioBase64, mimeType = 'audio/wav', smartTranscript }) {
  const criteria = buildStanceCriteria();
  const questions = {
    stance: {
      type: 'choice',
      instructions:
        'Classify the speaker\'s primary communicative stance based strictly on the provided input. Focus on pragmatic intent (hesitation, polite refusal, playful skepticism/irony, urgent warning, or warm reassurance).',
      criteria
    },
    literal_vs_delivery_tension: {
      type: 'noul',
      instructions:
        'Is there tension or irony between the literal surface wording and the speaker\'s actual stance (e.g., polite or positive words masking hesitation, refusal, or skepticism)?'
    },
    perceived_certainty: {
      type: 'score',
      instructions: 'Rate how certain and decisive the speaker comes across on a 1 (very hesitant/uncertain) to 5 (firm/decisive) scale.',
      criteria: [
        '1: Very hesitant, wavering, or doubtful',
        '2: Mildly tentative or reluctant',
        '3: Neutral or mixed certainty',
        '4: Mostly confident and clear',
        '5: Highly decisive, firm, or emphatic'
      ]
    }
  };

  const audioBlock = { type: 'audio', data: audioBase64, mime_type: mimeType };
  const textPrompt = `Cleaned transcript of a spoken utterance (no audio provided):\n"${smartTranscript || '(empty transcript)'}"`;

  const [textOnlyRes, audioOnlyRes, combinedRes] = await Promise.all([
    ai.decisions.create({
      model: MODELS.decision,
      input: textPrompt,
      questions
    }),
    ai.decisions.create({
      model: MODELS.decision,
      input: [
        { type: 'text', text: 'Listen carefully to the speaker\'s vocal delivery, rhythm, pauses, and intonation in this audio clip.' },
        audioBlock
      ],
      questions
    }),
    ai.decisions.create({
      model: MODELS.decision,
      input: [
        { type: 'text', text: `Audio clip together with its cleaned transcript ("${smartTranscript || ''}"):` },
        audioBlock
      ],
      questions
    })
  ]);

  const formatChannel = (res) => {
    const stanceAns = res?.answers?.stance;
    const tensionAns = res?.answers?.literal_vs_delivery_tension;
    const certaintyAns = res?.answers?.perceived_certainty;
    return {
      choice: stanceAns?.choice || 'hesitant_uncertain',
      choiceLabel: STANCE_MAP[stanceAns?.choice]?.label || stanceAns?.choice || 'Unknown',
      confidence: Number((stanceAns?.confidence ?? 0).toFixed(3)),
      probabilities: Object.fromEntries(
        STANCES.map((s) => [s.id, Number((stanceAns?.probabilities?.[s.id] ?? 0).toFixed(3))])
      ),
      tensionProb: Number((tensionAns?.noul ?? 0).toFixed(3)),
      certaintyScore: certaintyAns?.score ?? null,
      certaintyConfidence: Number((certaintyAns?.confidence ?? 0).toFixed(3))
    };
  };

  const textOnly = formatChannel(textOnlyRes);
  const audioOnly = formatChannel(audioOnlyRes);
  const combined = formatChannel(combinedRes);

  const transcriptGap = Number(computeTranscriptGap(audioOnly.probabilities, textOnly.probabilities).toFixed(3));
  const decisionFlipped = textOnly.choice !== audioOnly.choice;

  return {
    textOnly,
    audioOnly,
    combined,
    transcriptGap,
    transcriptGapPct: Math.round(transcriptGap * 100),
    decisionFlipped
  };
}

/**
 * Translate speech expressively using gemini-4-live-translate (BidiGenerateContent WS),
 * preserving the original speaker's vocal expression and cadence.
 * Authenticates via x-goog-api-key header (never places the API key in URL query params).
 */
export async function translateSpeechExpressive(_ai, { wavBuffer, targetLanguageCode = 'en', apiKey = process.env.GEMINI_API_KEY }) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const { pcm16k } = wavToMonoPcm(wavBuffer, 16000);
  const audioChunks = [];
  const transcriptParts = [];
  const inputTranscriptParts = [];

  const wsUrl = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  const ws = new WebSocket(wsUrl, {
    headers: { 'x-goog-api-key': apiKey }
  });

  let settleTimer = null;
  let finished = false;
  let resolveSetup;
  let rejectSetup;
  let resolveDone;
  let rejectDone;

  const setupPromise = new Promise((resolve, reject) => {
    resolveSetup = resolve;
    rejectSetup = reject;
  });
  const donePromise = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    if (settleTimer) clearTimeout(settleTimer);
    resolveDone();
  };

  const fail = (err) => {
    if (finished) return;
    finished = true;
    if (settleTimer) clearTimeout(settleTimer);
    const error = err instanceof Error ? err : new Error(String(err));
    rejectSetup(error);
    rejectDone(error);
  };

  const resetSettleTimer = (ms = 2200) => {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(finish, ms);
  };

  ws.on('open', () => {
    ws.send(JSON.stringify({
      setup: {
        model: `models/${MODELS.liveTranslate}`,
        generationConfig: {
          responseModalities: ['AUDIO'],
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false
          }
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {}
      }
    }));
  });

  let sentStreamEnd = false;
  const hasAudibleEnergy = (pcmBuf) => {
    let peak = 0;
    for (let i = 0; i + 1 < pcmBuf.length; i += 2) {
      const v = Math.abs(pcmBuf.readInt16LE(i));
      if (v > peak) peak = v;
      if (peak > 180) return true;
    }
    return false;
  };

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return;
    }

    if (msg.setupComplete) {
      resolveSetup();
      return;
    }
    if (msg.goAway) {
      finish();
      return;
    }

    const sc = msg.serverContent;
    if (!sc) return;

    for (const part of sc.modelTurn?.parts ?? []) {
      if (part.inlineData?.data) {
        const chunkBuf = Buffer.from(part.inlineData.data, 'base64');
        audioChunks.push(chunkBuf);
        if (sentStreamEnd && hasAudibleEnergy(chunkBuf)) {
          resetSettleTimer(2200);
        }
      }
    }
    if (sc.inputTranscription?.text) {
      inputTranscriptParts.push(sc.inputTranscription.text);
    }
    if (sc.outputTranscription?.text) {
      transcriptParts.push(sc.outputTranscription.text);
      if (sentStreamEnd) resetSettleTimer(2200);
    }
    if (sc.turnComplete && sentStreamEnd && audioChunks.length > 0) {
      resetSettleTimer(900);
    }
  });

  ws.on('error', (err) => fail(err));
  ws.on('close', (code, reasonBuf) => {
    const reason = reasonBuf ? reasonBuf.toString('utf8') : '';
    if (code !== 1000 && audioChunks.length === 0) {
      fail(new Error(`Live Translate WebSocket closed (code ${code}): ${reason || 'unexpected close'}`));
    } else {
      finish();
    }
  });

  try {
    await Promise.race([
      setupPromise,
      new Promise((_, rej) => setTimeout(() => rej(new Error('Live Translate setup timed out.')), 10_000))
    ]);

    // Stream 100ms chunks of 16kHz 16-bit LE mono PCM (3200 bytes) at real-time pace
    const step = 3200;
    for (let i = 0; i < pcm16k.length; i += step) {
      if (finished || ws.readyState !== WebSocket.OPEN) break;
      const slice = pcm16k.subarray(i, i + step);
      ws.send(JSON.stringify({
        realtimeInput: {
          audio: {
            data: slice.toString('base64'),
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      }));
      await new Promise((r) => setTimeout(r, 95));
    }

    // Pad 2800ms of trailing silence so slower utterances finish translating the final clause completely
    const zeroChunk = Buffer.alloc(step).toString('base64');
    for (let k = 0; k < 28; k++) {
      if (finished || ws.readyState !== WebSocket.OPEN) break;
      ws.send(JSON.stringify({
        realtimeInput: {
          audio: {
            data: zeroChunk,
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      }));
      await new Promise((r) => setTimeout(r, 95));
    }

    if (!finished && ws.readyState === WebSocket.OPEN) {
      sentStreamEnd = true;
      ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      resetSettleTimer(5500);
    }

    await Promise.race([
      donePromise,
      new Promise((resolve) => setTimeout(resolve, 18_000))
    ]);
  } finally {
    try {
      ws.close();
    } catch {
      // ignore close errors
    }
  }

  // Trim trailing all-silent chunks so playback ends cleanly
  while (audioChunks.length > 1 && !hasAudibleEnergy(audioChunks[audioChunks.length - 1])) {
    audioChunks.pop();
  }

  const pcmOut = concatNonEmptyPcm(audioChunks);
  if (pcmOut.length === 0) {
    throw new Error('Live Translate returned no audio chunks.');
  }

  return {
    wavBuffer: pcmToWav(pcmOut, 24000, 1),
    translatedText: transcriptParts.join('').trim(),
    inputTranscript: inputTranscriptParts.join('').trim()
  };
}

async function createTextWithFallback(ai, input) {
  try {
    return await ai.interactions.create({ model: MODELS.text, input });
  } catch (err) {
    if (err?.status === 429 || err?.statusCode === 429) {
      return await ai.interactions.create({ model: MODELS.textFallback, input });
    }
    throw err;
  }
}

/**
 * Flat text-pipeline translation baseline:
 * cleaned transcript -> text translation (gemini-helium) -> neutral TTS (gemini-3.8-flash-lite-tts).
 */
export async function translateFlatBaseline(ai, { smartTranscript, targetLanguageName = 'English', targetLocale = 'en-US' }) {
  const translateRes = await createTextWithFallback(
    ai,
    `Translate this cleaned spoken transcript cleanly and literally into ${targetLanguageName}. Return ONLY the translated sentence with no quotes or notes:\n\n${smartTranscript}`
  );

  const flatText = (translateRes.output_text || smartTranscript).trim().replace(/^["']|["']$/g, '');
  const { buffer: wavBuffer } = await synthesizeSpeech(ai, {
    text: flatText,
    style: 'Speak in a clean, neutral, even, matter-of-fact standard assistant voice without dramatic pauses, irony, or hesitation.',
    voice: 'Fola',
    language: targetLocale,
    preferLite: true
  });

  return {
    flatText,
    wavBuffer
  };
}

/**
 * Generate concise plain-language + ELI5 insights explaining the Transcript Gap.
 */
export async function explainTranscriptGap(ai, { languageName, smartTranscript, verbatimTranscript, ablation, targetStanceLabel }) {
  const prompt = `You are a human-computer interaction researcher writing for Research4Humans (clear, warm, grounded, never claiming AI can read true internal emotions—only audible vocal delivery cues).

Analyze this channel ablation result:
- Language: ${languageName || 'Spoken audio'}
- Verbatim transcript: "${verbatimTranscript || ''}"
- Smart (cleaned) transcript: "${smartTranscript || ''}"
- Transcript-only top prediction: ${ablation.textOnly.choiceLabel} (${Math.round(ablation.textOnly.confidence * 100)}%)
- Raw audio-only top prediction: ${ablation.audioOnly.choiceLabel} (${Math.round(ablation.audioOnly.confidence * 100)}%)
- Audio + transcript combined: ${ablation.combined.choiceLabel} (${Math.round(ablation.combined.confidence * 100)}%)
- Transcript Gap Score (distribution shift): ${ablation.transcriptGapPct}%
${targetStanceLabel ? `- Intended stimulus stance: ${targetStanceLabel}` : ''}

Return valid JSON only with exactly two string keys:
{
  "researchSummary": "2 concise sentences explaining what stayed vs. shifted between the cleaned text and raw vocal delivery, grounded in pacing, pauses, or wording.",
  "eli5Summary": "1–2 warm, everyday sentences explaining this like I'm 5, using a clear concrete comparison."
}`;

  const res = await createTextWithFallback(ai, prompt);

  const raw = (res.output_text || '').trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.researchSummary && parsed.eli5Summary) {
        return {
          researchSummary: String(parsed.researchSummary).trim(),
          eli5Summary: String(parsed.eli5Summary).trim()
        };
      }
    } catch {
      // fall through to deterministic fallback
    }
  }

  return {
    researchSummary: ablation.decisionFlipped
      ? `Cleaned text pointed toward ${ablation.textOnly.choiceLabel}, whereas audible delivery shifted the balance toward ${ablation.audioOnly.choiceLabel} (${ablation.transcriptGapPct}% distribution shift).`
      : `Both the cleaned transcript and audible delivery aligned on ${ablation.audioOnly.choiceLabel}, with a ${ablation.transcriptGapPct}% probability shift between channels.`,
    eli5Summary: ablation.decisionFlipped
      ? `Reading only the words made it sound like ${ablation.textOnly.choiceLabel.toLowerCase()}, but hearing the speaker's voice revealed ${ablation.audioOnly.choiceLabel.toLowerCase()}.`
      : `Here, both the words and the way the voice sounded pointed to ${ablation.audioOnly.choiceLabel.toLowerCase()}.`
  };
}
