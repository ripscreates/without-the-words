/**
 * Without the Words — Research4Humans interactive frontend
 * Implements 3-act curated perception lab + opt-in Live Studio with browser-local 16kHz WAV recording.
 */

const state = {
  pack: null,
  selectedLang: null,
  selectedClipId: null,
  selectedGuess: null,
  revealedIds: new Set(),
  guessesByClip: new Map(),
  eli5: false,
  motionPaused: false,
  waveformPeaks: [],
  waveformRafId: null,
  liveAudioBlob: null,
  livePreviewUrl: null,
  liveSmartTranscript: '',
  isRecording: false,
  mediaStream: null,
  audioCtx: null,
  recSamples: [],
  recTimerId: null,
  recStartMs: 0
};

const SHAPE_SVG = {
  wave: '<svg class="stance-shape" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 13 Q6 6 10 13 T18 13 T22 10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
  diamond: '<svg class="stance-shape" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 21,12 12,21 3,12" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  triangle: '<svg class="stance-shape" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,4 21,19 3,19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  burst: '<svg class="stance-shape" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2 14.8,8.5 22,9.2 16.5,14 18.2,21 12,17.2 5.8,21 7.5,14 2,9.2 9.2,8.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/></svg>',
  circle: '<svg class="stance-shape" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>'
};

const $ = (id) => document.getElementById(id);

/* -------------------- Theme, Motion, ELI5 & Tabs -------------------- */

function initHeaderControls() {
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  const themeBtn = $('theme-toggle');
  themeBtn.addEventListener('click', () => {
    const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const stored = safeGetStorage('wtw-color-scheme');
    const currentlyDark = stored ? stored === 'dark' : sysDark;
    const target = currentlyDark ? 'light' : 'dark';
    const matchesSystem = (target === 'dark') === sysDark;
    if (matchesSystem) {
      safeRemoveStorage('wtw-color-scheme');
      metaScheme.content = 'light dark';
    } else {
      safeSetStorage('wtw-color-scheme', target);
      metaScheme.content = target;
    }
    requestAnimationFrame(() => renderWaveformCanvas($('source-waveform'), getAudioProgress($('source-audio'))));
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'wtw-color-scheme') {
      metaScheme.content = e.newValue ?? 'light dark';
    }
  });

  const motionBtn = $('motion-toggle');
  motionBtn.addEventListener('click', () => {
    state.motionPaused = !state.motionPaused;
    document.body.classList.toggle('motion-paused', state.motionPaused);
    motionBtn.textContent = state.motionPaused ? 'Resume motion' : 'Pause motion';
  });

  const eli5Btn = $('eli5-toggle');
  eli5Btn.addEventListener('click', () => {
    state.eli5 = !state.eli5;
    eli5Btn.setAttribute('aria-pressed', String(state.eli5));
    applyCopyMode();
  });

  const dialog = $('methods-dialog');
  $('methods-btn').addEventListener('click', () => dialog.showModal());
  $('close-methods-btn').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

function safeGetStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSetStorage(key, val) {
  try { localStorage.setItem(key, val); } catch {}
}
function safeRemoveStorage(key) {
  try { localStorage.removeItem(key); } catch {}
}

function applyCopyMode() {
  document.querySelectorAll('[data-copy-research]').forEach((el) => {
    el.textContent = state.eli5 ? el.dataset.copyEli5 : el.dataset.copyResearch;
  });
  const clip = getCurrentClip();
  if (clip && state.revealedIds.has(clip.id)) {
    $('gap-explanation').textContent = state.eli5
      ? clip.explanation?.eli5Summary || clip.explanation?.researchSummary || ''
      : clip.explanation?.researchSummary || '';
  }
  renderStanceOptions();
}

function initTabs() {
  const tabs = [
    { tab: $('tab-curated'), panel: $('panel-curated') },
    { tab: $('tab-live'), panel: $('panel-live') }
  ];

  function activate(index, focusTab = false) {
    tabs.forEach(({ tab, panel }, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', 'until-found');
      }
    });
    if (focusTab) tabs[index].tab.focus();
  }

  tabs.forEach(({ tab, panel }, i) => {
    tab.addEventListener('click', () => activate(i));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        activate(next, true);
      }
    });
    panel.addEventListener('beforematch', () => activate(i));
  });

  $('jump-live-btn').addEventListener('click', () => {
    activate(1, true);
    $('panel-live').scrollIntoView({ behavior: state.motionPaused ? 'auto' : 'smooth', block: 'start' });
  });
}

/* -------------------- Curated 5-Language Lab -------------------- */

function getCurrentClip() {
  return state.pack?.clips?.find((c) => c.id === state.selectedClipId) || null;
}

function getLanguageClips(langCode) {
  return (state.pack?.clips || []).filter((c) => c.languageCode === langCode);
}

async function loadPack() {
  const res = await fetch('/api/pack');
  const data = await res.json();
  state.pack = data;

  if (!data.liveStudioConfigured) {
    $('live-unavailable-alert').hidden = false;
    $('record-btn').disabled = true;
    $('record-btn').textContent = 'Live Studio paused';
    $('wav-file-input').disabled = true;
    $('live-source-lang').disabled = true;
    $('live-target-lang').disabled = true;
    $('run-live-audit-btn').disabled = true;
    $('run-live-translate-btn').disabled = true;
    document.querySelector('.studio-controls')?.classList.add('is-disabled');
  }

  if (!data.packReady || !data.clips?.length) {
    $('pack-empty-notice').hidden = false;
    $('curated-app').hidden = true;
    return;
  }

  $('pack-empty-notice').hidden = true;
  $('curated-app').hidden = false;

  // Populate provenance modal
  const provEl = $('provenance-list');
  provEl.textContent = data.clips
    .map((c) => `${c.id}.wav · ${c.languageName} · voice=${c.voice} · ${c.durationSec}s · sha256=${(c.sha256 || '').slice(0, 16)}…`)
    .join('\n');

  state.selectedLang = data.languages[0]?.code || data.clips[0].languageCode;
  renderLanguagePills();
  selectLanguage(state.selectedLang);
}

function renderLanguagePills() {
  const container = $('language-pills');
  container.innerHTML = '';
  for (const lang of state.pack.languages) {
    const count = getLanguageClips(lang.code).length;
    if (count === 0) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-btn';
    btn.setAttribute('aria-pressed', String(lang.code === state.selectedLang));
    btn.innerHTML = `${lang.name} <span lang="${lang.shortCode}">${lang.nativeName}</span>`;
    btn.addEventListener('click', () => selectLanguage(lang.code));
    container.appendChild(btn);
  }
}

function selectLanguage(langCode) {
  state.selectedLang = langCode;
  renderLanguagePills();
  const clips = getLanguageClips(langCode);
  if (clips.length > 0) {
    selectClip(clips[0].id);
  }
}

function renderClipPills() {
  const container = $('clip-pills');
  container.innerHTML = '';
  const clips = getLanguageClips(state.selectedLang);
  clips.forEach((clip, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'clip-btn';
    const done = state.revealedIds.has(clip.id);
    btn.setAttribute('aria-pressed', String(clip.id === state.selectedClipId));
    btn.textContent = `Clip ${idx + 1}${done ? ' ✓' : ''}`;
    btn.addEventListener('click', () => selectClip(clip.id));
    container.appendChild(btn);
  });
}

function selectClip(clipId) {
  state.selectedClipId = clipId;
  state.selectedGuess = state.guessesByClip.get(clipId) || null;
  renderClipPills();

  const clip = getCurrentClip();
  if (!clip) return;

  // Reset all audio players when switching clips
  pauseOtherAudio(null);
  const audio = $('source-audio');
  audio.pause();
  audio.src = clip.audioUrl;
  $('source-play-btn').innerHTML = '<span aria-hidden="true">▶</span> Play voice clip';
  $('clip-lang-badge').textContent = `${clip.languageName} · ${clip.nativeLanguageName}`;
  $('clip-duration-badge').textContent = `${clip.durationSec}s`;
  $('clip-status').textContent = 'Ready to play';

  drawWaveformFromUrl(clip.audioUrl, $('source-waveform'));
  renderStanceOptions();

  const isRevealed = state.revealedIds.has(clip.id);
  $('reveal-btn').disabled = !state.selectedGuess;
  $('act-2').hidden = !isRevealed;
  $('act-3').hidden = !isRevealed;
  if (isRevealed) {
    renderReveal(clip);
  }
}

function renderStanceOptions() {
  const container = $('stance-options');
  if (!state.pack?.stances) return;
  container.innerHTML = '';
  for (const stance of state.pack.stances) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stance-card-btn';
    btn.setAttribute('aria-pressed', String(state.selectedGuess === stance.id));
    btn.innerHTML = `
      <span class="stance-card-top">${SHAPE_SVG[stance.shape] || ''}<span>${stance.label}</span></span>
      <span class="stance-card-desc">${state.eli5 ? stance.eli5 : stance.description}</span>
    `;
    btn.addEventListener('click', () => {
      state.selectedGuess = stance.id;
      $('reveal-btn').disabled = false;
      renderStanceOptions();
    });
    container.appendChild(btn);
  }
}

function updateHumanScore() {
  let total = 0;
  let humanCorrect = 0;
  let textCorrect = 0;
  let audioCorrect = 0;
  let gapSum = 0;

  for (const [clipId, guess] of state.guessesByClip.entries()) {
    const clip = state.pack.clips.find((c) => c.id === clipId);
    if (!clip || !guess) continue;
    total += 1;
    if (guess === clip.targetStance) humanCorrect += 1;
    if (clip.ablation?.textOnly?.choice === clip.targetStance) textCorrect += 1;
    if (clip.ablation?.audioOnly?.choice === clip.targetStance) audioCorrect += 1;
    gapSum += Number(clip.ablation?.transcriptGapPct || 0);
  }

  $('human-score').textContent = `${humanCorrect} / ${total}`;

  const card = $('session-scorecard');
  if (total === 0) {
    card.hidden = true;
    return;
  }

  const pct = (n) => Math.round((n / total) * 100);
  const avgGap = Math.round(gapSum / total);
  const rows = [
    {
      label: 'Your Human Ear (no words)',
      value: `${humanCorrect} / ${total}`,
      pct: pct(humanCorrect),
      cardClass: 'scorecard-metric-human',
      fillClass: 'scorecard-fill-human'
    },
    {
      label: 'Cleaned-Text AI Only',
      value: `${textCorrect} / ${total}`,
      pct: pct(textCorrect),
      cardClass: '',
      fillClass: 'scorecard-fill-text'
    },
    {
      label: 'Raw-Audio AI Only',
      value: `${audioCorrect} / ${total}`,
      pct: pct(audioCorrect),
      cardClass: 'scorecard-metric-audio',
      fillClass: ''
    }
  ];

  $('scorecard-bars').innerHTML = rows.map((r) => `
    <div class="scorecard-metric ${r.cardClass}">
      <p class="eyebrow">${r.label}</p>
      <div class="scorecard-big">${r.value} <span class="mono-chip">${r.pct}%</span></div>
      <div class="prob-track">
        <div class="prob-fill ${r.fillClass}" style="width: ${r.pct}%"></div>
      </div>
    </div>
  `).join('');

  $('scorecard-insight').textContent =
    total < 3
      ? `Try ${3 - total} more clip${3 - total === 1 ? '' : 's'} across other languages to build your cross-language comparison (average Transcript Gap so far: ${avgGap}%).`
      : `Across ${total} blind clips (average Transcript Gap: ${avgGap}%), your ear matched ${pct(humanCorrect)}% of intended stances compared with ${pct(textCorrect)}% for cleaned text alone and ${pct(audioCorrect)}% for raw audio.`;

  card.hidden = false;
}

function renderReveal(clip) {
  const guess = state.guessesByClip.get(clip.id);
  const stanceMap = Object.fromEntries(state.pack.stances.map((s) => [s.id, s]));
  const targetLabel = stanceMap[clip.targetStance]?.label || clip.targetStanceLabel;

  const outcomeEl = $('guess-outcome');
  if (!guess) {
    outcomeEl.textContent = `Target delivery stance: ${targetLabel}.`;
  } else if (guess === clip.targetStance) {
    outcomeEl.textContent = `Spot on! Even without reading the words, your ear caught "${targetLabel}".`;
  } else {
    const guessLabel = stanceMap[guess]?.label || guess;
    outcomeEl.textContent = `You guessed "${guessLabel}" — target delivery was "${targetLabel}". Notice below how the cleaned text vs. raw audio behaved.`;
  }

  $('gap-score-value').textContent = `${clip.ablation.transcriptGapPct}%`;
  const flipBadge = $('gap-flip-badge');
  if (flipBadge) flipBadge.hidden = !clip.ablation.decisionFlipped;
  $('gap-explanation').textContent = state.eli5
    ? clip.explanation?.eli5Summary || clip.explanation?.researchSummary || ''
    : clip.explanation?.researchSummary || '';
  $('clip-design-note').textContent = clip.designNote || '';

  // Verbatim with stripped tokens highlighted
  const verbatimEl = $('verbatim-text');
  verbatimEl.setAttribute('lang', clip.langTag);
  verbatimEl.innerHTML = '';
  const tokens = clip.transcription?.diff?.annotatedVerbatim || [];
  const joinSpaces = clip.transcription?.diff?.joinSpaces !== false;
  if (tokens.length > 0) {
    tokens.forEach((item, idx) => {
      if (idx > 0 && joinSpaces) verbatimEl.appendChild(document.createTextNode(' '));
      if (item.status === 'stripped') {
        const mark = document.createElement('span');
        mark.className = 'token-stripped';
        mark.textContent = item.token;
        verbatimEl.appendChild(mark);
      } else {
        verbatimEl.appendChild(document.createTextNode(item.token));
      }
    });
  } else {
    verbatimEl.textContent = clip.transcription?.verbatimText || clip.script;
  }

  const romEl = $('romanization-line');
  if (clip.romanization) {
    romEl.hidden = false;
    romEl.textContent = clip.romanization;
  } else {
    romEl.hidden = true;
  }

  $('english-gloss').textContent = clip.englishGloss;

  const smartEl = $('smart-text');
  smartEl.setAttribute('lang', clip.langTag);
  smartEl.textContent = clip.transcription?.smartText || clip.script;

  const removed = clip.transcription?.diff?.removedTokens || [];
  const removedSummary = joinSpaces ? removed.join(', ') : removed.join('');
  $('stripped-note').textContent = removed.length > 0
    ? `Smart cleanup removed or altered: ${removedSummary}`
    : 'Verbatim and smart transcripts matched on text — any gap below comes purely from vocal rhythm, pauses, and pitch.';

  // Word timestamps (render only when real non-zero offsets were returned)
  const timingRow = $('word-timing-row');
  timingRow.innerHTML = '';
  const words = (clip.transcription?.words || []).slice(0, 14);
  const hasRealTimings = words.some((w) => Number(w.startSec) > 0 || Number(w.endSec) > 0);
  timingRow.hidden = !hasRealTimings;
  if (hasRealTimings) {
    for (const w of words) {
      const chip = document.createElement('span');
      chip.className = 'timing-chip';
      chip.textContent = `${w.word} (${w.startSec}s)`;
      timingRow.appendChild(chip);
    }
  }

  renderAblationCards($('ablation-cards'), clip.ablation);
  renderAblationTable($('ablation-table-body'), clip.ablation);

  // Act 3 translations
  $('flat-translation-text').textContent = clip.translations?.flat?.translatedText || clip.englishGloss;
  const flatAudio = $('flat-audio');
  if (clip.translations?.flat?.audioUrl) {
    flatAudio.src = clip.translations.flat.audioUrl;
    flatAudio.hidden = false;
  } else {
    flatAudio.hidden = true;
  }

  $('expressive-translation-text').textContent = clip.translations?.expressive?.translatedText || clip.englishGloss;
  const expAudio = $('expressive-audio');
  const expNote = $('expressive-fallback-note');
  if (clip.translations?.expressive?.ok && clip.translations?.expressive?.audioUrl) {
    expAudio.src = clip.translations.expressive.audioUrl;
    expAudio.hidden = false;
    expNote.hidden = true;
  } else {
    expAudio.hidden = true;
    expNote.hidden = false;
    expNote.textContent = clip.translations?.expressive?.error || 'Expressive audio track unavailable for this clip.';
  }

  $('act-2').hidden = false;
  $('act-3').hidden = false;
}

function renderAblationCards(container, ablation) {
  container.innerHTML = '';
  const channels = [
    { key: 'textOnly', title: 'Cleaned Transcript Only', highlight: false },
    { key: 'audioOnly', title: 'Raw Audio Only', highlight: true },
    { key: 'combined', title: 'Audio + Transcript', highlight: false }
  ];

  for (const ch of channels) {
    const data = ablation[ch.key];
    const card = document.createElement('div');
    card.className = `channel-card${ch.highlight ? ' channel-highlight' : ''}`;
    const sorted = [...state.pack.stances]
      .map((s) => ({ stance: s, prob: Number(data.probabilities?.[s.id] ?? 0) }))
      .sort((a, b) => b.prob - a.prob)
      .slice(0, 3);

    card.innerHTML = `
      <p class="eyebrow">${ch.title}</p>
      <div class="channel-winner">
        <span>${data.choiceLabel}</span>
        <span class="mono-chip">${Math.round(data.confidence * 100)}%</span>
      </div>
      <div class="prob-rows">
        ${sorted.map(({ stance, prob }, idx) => `
          <div class="prob-row">
            <div class="prob-row-head">
              <span>${stance.shortLabel}</span>
              <span>${Math.round(prob * 100)}%</span>
            </div>
            <div class="prob-track">
              <div class="prob-fill ${idx > 0 ? 'prob-fill-muted' : ''}" style="width: ${Math.round(prob * 100)}%"></div>
            </div>
          </div>
        `).join('')}
      </div>
      <p class="muted-note">Words-vs-tone tension: ${Math.round((data.tensionProb ?? 0) * 100)}%</p>
    `;
    container.appendChild(card);
  }
}

function renderAblationTable(tbody, ablation) {
  tbody.innerHTML = '';
  for (const stance of state.pack.stances) {
    const tr = document.createElement('tr');
    const pText = Math.round((ablation.textOnly.probabilities?.[stance.id] ?? 0) * 100);
    const pAudio = Math.round((ablation.audioOnly.probabilities?.[stance.id] ?? 0) * 100);
    const pBoth = Math.round((ablation.combined.probabilities?.[stance.id] ?? 0) * 100);
    tr.innerHTML = `
      <th scope="row">${stance.label}</th>
      <td>${pText}%</td>
      <td>${pAudio}%</td>
      <td>${pBoth}%</td>
    `;
    tbody.appendChild(tr);
  }
}

function pauseOtherAudio(activeAudio) {
  document.querySelectorAll('audio').forEach((el) => {
    if (el !== activeAudio && !el.paused) {
      el.pause();
    }
  });
}

function getAudioProgress(audio) {
  if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return 0;
  return Math.max(0, Math.min(1, audio.currentTime / audio.duration));
}

function initActControls() {
  const audio = $('source-audio');
  const playBtn = $('source-play-btn');
  const canvas = $('source-waveform');

  // Ensure no two audio tracks ever overlap, and highlight active A/B translation cards
  document.querySelectorAll('audio').forEach((el) => {
    const abCard = el.closest('.ab-card');
    el.addEventListener('play', () => {
      pauseOtherAudio(el);
      abCard?.classList.add('is-playing');
    });
    const clearHighlight = () => abCard?.classList.remove('is-playing');
    el.addEventListener('pause', clearHighlight);
    el.addEventListener('ended', clearHighlight);
  });

  const stopWaveformLoop = () => {
    if (state.waveformRafId) {
      cancelAnimationFrame(state.waveformRafId);
      state.waveformRafId = null;
    }
  };

  const tickWaveform = () => {
    renderWaveformCanvas(canvas, getAudioProgress(audio));
    if (!audio.paused && !audio.ended) {
      state.waveformRafId = requestAnimationFrame(tickWaveform);
    } else {
      state.waveformRafId = null;
    }
  };

  playBtn.addEventListener('click', () => {
    if (audio.paused) {
      if (audio.ended || audio.currentTime >= (audio.duration || 0) - 0.05) {
        audio.currentTime = 0;
      }
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  });

  canvas.addEventListener('click', (e) => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    renderWaveformCanvas(canvas, ratio);
    if (audio.paused) {
      audio.play().catch(() => {});
    }
  });

  audio.addEventListener('play', () => {
    playBtn.innerHTML = '<span aria-hidden="true">⏸</span> Pause clip';
    $('clip-status').textContent = 'Playing…';
    const reduceMotion = state.motionPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      stopWaveformLoop();
      state.waveformRafId = requestAnimationFrame(tickWaveform);
    }
  });
  audio.addEventListener('timeupdate', () => {
    if (!state.waveformRafId) {
      renderWaveformCanvas(canvas, getAudioProgress(audio));
    }
  });
  audio.addEventListener('pause', () => {
    stopWaveformLoop();
    playBtn.innerHTML = '<span aria-hidden="true">▶</span> Play voice clip';
    $('clip-status').textContent = 'Paused';
    renderWaveformCanvas(canvas, getAudioProgress(audio));
  });
  audio.addEventListener('ended', () => {
    stopWaveformLoop();
    playBtn.innerHTML = '<span aria-hidden="true">↻</span> Replay clip';
    $('clip-status').textContent = 'Finished — pick a stance below';
    renderWaveformCanvas(canvas, 1);
  });

  $('reveal-btn').addEventListener('click', () => {
    const clip = getCurrentClip();
    if (!clip || !state.selectedGuess) return;
    state.guessesByClip.set(clip.id, state.selectedGuess);
    state.revealedIds.add(clip.id);
    updateHumanScore();
    renderClipPills();
    renderReveal(clip);
    $('act-2').scrollIntoView({ behavior: state.motionPaused ? 'auto' : 'smooth', block: 'start' });
  });

  $('skip-reveal-btn').addEventListener('click', () => {
    const clip = getCurrentClip();
    if (!clip) return;
    state.revealedIds.add(clip.id);
    renderClipPills();
    renderReveal(clip);
    $('act-2').scrollIntoView({ behavior: state.motionPaused ? 'auto' : 'smooth', block: 'start' });
  });

  $('next-clip-btn').addEventListener('click', () => {
    const all = state.pack?.clips || [];
    if (!all.length) return;
    const idx = all.findIndex((c) => c.id === state.selectedClipId);
    const next = all[(idx + 1) % all.length];
    state.selectedLang = next.languageCode;
    renderLanguagePills();
    selectClip(next.id);
    $('act-1').scrollIntoView({ behavior: state.motionPaused ? 'auto' : 'smooth', block: 'start' });
  });
}

/* -------------------- Canvas Waveform Drawing -------------------- */

function renderWaveformCanvas(canvas, progress = 0) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const peaks = state.waveformPeaks;
  if (!peaks || peaks.length === 0) return;

  const bars = peaks.length;
  const mid = canvas.height / 2;
  const barW = canvas.width / bars;
  const styles = getComputedStyle(document.documentElement);
  const accentColor = styles.getPropertyValue('--accent').trim() || '#0f4c4c';
  const unplayedColor = styles.getPropertyValue('--border-strong').trim() || '#c9b0a4';
  const playedCutoff = Math.round(progress * bars);

  for (let i = 0; i < bars; i++) {
    const h = Math.max(4, peaks[i] * (canvas.height - 10));
    ctx.fillStyle = progress > 0 && i >= playedCutoff ? unplayedColor : accentColor;
    ctx.fillRect(i * barW + 2, mid - h / 2, Math.max(2, barW - 4), h);
  }
}

async function drawWaveformFromUrl(url, canvas) {
  state.waveformPeaks = [];
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  try {
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await audioCtx.decodeAudioData(arr);
    const data = decoded.getChannelData(0);
    await audioCtx.close();

    const bars = 68;
    const step = Math.max(1, Math.floor(data.length / bars));
    const peaks = [];
    for (let i = 0; i < bars; i++) {
      let peak = 0;
      const start = i * step;
      for (let j = 0; j < step; j++) {
        const v = Math.abs(data[start + j] || 0);
        if (v > peak) peak = v;
      }
      peaks.push(peak);
    }
    state.waveformPeaks = peaks;
    renderWaveformCanvas(canvas, 0);
  } catch {
    // Graceful silent fallback if audio decode unavailable
  }
}

/* -------------------- Live Studio (16kHz Mono WAV Recorder + API) -------------------- */

function encodeFloat32ToWav16k(chunks, inputSampleRate) {
  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const outLen = Math.max(1, Math.round((merged.length * targetRate) / inputSampleRate));
  const pcm = new Int16Array(outLen);
  const ratio = inputSampleRate / targetRate;

  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = merged[Math.min(idx, merged.length - 1)] || 0;
    const s1 = merged[Math.min(idx + 1, merged.length - 1)] || s0;
    const val = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    pcm[i] = val < 0 ? val * 0x8000 : val * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(buffer);
  const writeStr = (pos, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(buffer, 44).set(new Uint8Array(pcm.buffer));
  return new Blob([buffer], { type: 'audio/wav' });
}

function setLiveAudioBlob(blob) {
  if (state.livePreviewUrl) URL.revokeObjectURL(state.livePreviewUrl);
  state.liveAudioBlob = blob;
  state.liveSmartTranscript = '';
  state.livePreviewUrl = URL.createObjectURL(blob);
  $('live-preview-audio').src = state.livePreviewUrl;
  $('live-preview-row').hidden = false;
  $('live-error').hidden = true;
}

function showLiveError(msg) {
  const el = $('live-error');
  el.textContent = msg;
  el.hidden = false;
}

function initLiveStudio() {
  const recordBtn = $('record-btn');

  async function stopRecording() {
    if (!state.isRecording) return;
    state.isRecording = false;
    clearInterval(state.recTimerId);
    recordBtn.textContent = 'Start 10s mic recording';

    const sampleRate = state.audioCtx?.sampleRate || 48000;
    try {
      state.mediaStream?.getTracks().forEach((t) => t.stop());
      await state.audioCtx?.close();
    } catch {}

    if (state.recSamples.length > 0) {
      const wavBlob = encodeFloat32ToWav16k(state.recSamples, sampleRate);
      setLiveAudioBlob(wavBlob);
    }
    state.recSamples = [];
  }

  recordBtn.addEventListener('click', async () => {
    $('live-error').hidden = true;
    if (state.isRecording) {
      await stopRecording();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);

      state.recSamples = [];
      processor.onaudioprocess = (e) => {
        if (!state.isRecording) return;
        state.recSamples.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      state.mediaStream = stream;
      state.audioCtx = audioCtx;
      state.isRecording = true;
      state.recStartMs = Date.now();
      recordBtn.textContent = 'Stop recording';

      state.recTimerId = setInterval(() => {
        const elapsed = (Date.now() - state.recStartMs) / 1000;
        $('record-timer').textContent = `${elapsed.toFixed(1)} s`;
        if (elapsed >= 10) stopRecording();
      }, 100);
    } catch {
      showLiveError('Microphone access was blocked or unavailable. You can still upload a local WAV file or explore the 5-Language Lab.');
    }
  });

  $('wav-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showLiveError('Please pick a WAV file under 5 MB (max ~15 seconds).');
      return;
    }
    setLiveAudioBlob(file);
  });

  $('run-live-audit-btn').addEventListener('click', async () => {
    if (!state.liveAudioBlob) return;
    $('live-error').hidden = true;
    $('live-progress').hidden = false;
    $('live-progress-label').textContent = 'Running verbatim vs. smart transcription and calibrated 3-channel ablation…';

    try {
      const fd = new FormData();
      fd.append('audio', state.liveAudioBlob, 'recording.wav');
      fd.append('languageCode', $('live-source-lang').value);

      const res = await fetch('/api/analyze', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');

      state.liveSmartTranscript = data.transcription?.smartText || '';
      $('live-gap-value').textContent = `${data.ablation.transcriptGapPct}%`;
      $('live-explanation').textContent = state.eli5
        ? data.explanation.eli5Summary
        : data.explanation.researchSummary;
      $('live-verbatim').textContent = data.transcription.verbatimText || '(no speech detected)';
      $('live-smart').textContent = data.transcription.smartText || '(no speech detected)';
      renderAblationCards($('live-ablation-cards'), data.ablation);
      $('live-results').hidden = false;
    } catch (err) {
      showLiveError(err.message);
    } finally {
      $('live-progress').hidden = true;
    }
  });

  $('run-live-translate-btn').addEventListener('click', async () => {
    if (!state.liveAudioBlob) return;
    $('live-error').hidden = true;
    $('live-progress').hidden = false;
    $('live-progress-label').textContent = 'Generating expressive speech-to-speech vs. flat text translation…';

    try {
      const fd = new FormData();
      fd.append('audio', state.liveAudioBlob, 'recording.wav');
      fd.append('targetLanguage', $('live-target-lang').value);
      if (state.liveSmartTranscript) fd.append('smartTranscript', state.liveSmartTranscript);

      const res = await fetch('/api/translate-compare', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation comparison failed.');

      $('live-flat-text').textContent = data.flat?.translatedText || '';
      if (data.flat?.ok && data.flat?.audioBase64) {
        $('live-flat-audio').src = `data:${data.flat.mimeType};base64,${data.flat.audioBase64}`;
        $('live-flat-audio').hidden = false;
      }

      $('live-expressive-text').textContent = data.expressive?.translatedText || '';
      if (data.expressive?.ok && data.expressive?.audioBase64) {
        $('live-expressive-audio').src = `data:${data.expressive.mimeType};base64,${data.expressive.audioBase64}`;
        $('live-expressive-audio').hidden = false;
        $('live-expressive-err').hidden = true;
      } else {
        $('live-expressive-audio').hidden = true;
        $('live-expressive-err').hidden = false;
        $('live-expressive-err').textContent = data.expressive?.error || 'Expressive stream unavailable.';
      }

      $('live-translation-results').hidden = false;
    } catch (err) {
      showLiveError(err.message);
    } finally {
      $('live-progress').hidden = true;
    }
  });

  window.addEventListener('pagehide', () => {
    if (state.livePreviewUrl) URL.revokeObjectURL(state.livePreviewUrl);
  });
}

/* -------------------- Boot -------------------- */

initHeaderControls();
initTabs();
initActControls();
initLiveStudio();
loadPack().catch((err) => {
  console.error('Failed to load pack:', err);
  $('pack-empty-notice').hidden = false;
});
