/**
 * Curated multilingual pragmatic stance stimuli for "Without the Words".
 * 100% original synthetic scripts generated fresh via Gemini TTS — cleanly separate
 * from Cue Lens IRB stimuli and RAVDESS recordings.
 */

export const STANCES = [
  {
    id: 'hesitant_uncertain',
    label: 'Hesitant / Uncertain',
    shortLabel: 'Hesitant',
    shape: 'wave',
    eli5: 'The words sound like "maybe yes," but the pauses and shaky tone say "I am not sure."',
    description: 'Doubtful, wavering, reluctant agreement, or hedged uncertainty signaled through pauses and pitch contour.',
    rubric: 'Speaker sounds doubtful, hesitant, uncertain, or reluctantly agreeing despite polite or tentative wording.'
  },
  {
    id: 'polite_refusal',
    label: 'Polite Refusal',
    shortLabel: 'Refusal',
    shape: 'diamond',
    eli5: 'The words sound friendly, but the slow drop in voice gently says "no thanks."',
    description: 'A soft decline or unwilling brush-off wrapped in warm, socially polite phrasing.',
    rubric: 'Speaker is gently declining, refusing, or signaling reluctance behind polite or warm phrasing.'
  },
  {
    id: 'playful_skepticism',
    label: 'Playful Skepticism',
    shortLabel: 'Skeptical',
    shape: 'triangle',
    eli5: 'The words sound super positive, like "great job!", but the teasing tone means "yeah, right."',
    description: 'Dry irony, teasing doubt, or literal praise flipped into skepticism by drawled or flat prosody.',
    rubric: 'Speaker expresses dry irony, playful skepticism, or teasing disbelief, often saying positive literal words while signaling doubt.'
  },
  {
    id: 'urgent_warning',
    label: 'Urgent Warning',
    shortLabel: 'Urgent',
    shape: 'burst',
    eli5: 'Fast, sharp voice telling someone to stop and pay attention right now.',
    description: 'High-priority alert, immediate caution, or sharp instruction carried by crisp onset and tempo.',
    rubric: 'Speaker delivers an urgent warning, immediate alert, or sharp caution requiring quick attention.'
  },
  {
    id: 'warm_reassurance',
    label: 'Warm Reassurance',
    shortLabel: 'Reassuring',
    shape: 'circle',
    eli5: 'A calm, steady, gentle voice helping someone slow down and feel safe.',
    description: 'Calm, grounded, supportive comfort signaled by even pacing and warm vocal inflection.',
    rubric: 'Speaker offers calm, steady, genuine warmth, comfort, or supportive reassurance.'
  }
];

export const STANCE_MAP = Object.fromEntries(STANCES.map((s) => [s.id, s]));

export const LANGUAGES = [
  { code: 'ja-JP', shortCode: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko-KR', shortCode: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'hi-IN', shortCode: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'es-MX', shortCode: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr-FR', shortCode: 'fr', name: 'French', nativeName: 'Français' }
];

export const TRANSLATION_TARGETS = [
  { code: 'en', name: 'English' },
  { code: 'ja', name: 'Japanese (日本語)' },
  { code: 'ko', name: 'Korean (한국어)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' }
];

/**
 * 10 starter clips (2 per language across all 5 languages, covering all 5 stances twice).
 * Each language includes a high-Transcript-Gap "words vs. delivery" clip plus a contrasting prosodic clip.
 */
export const STARTER_CLIPS = [
  {
    id: 'ja-hesitant',
    languageCode: 'ja-JP',
    langTag: 'ja',
    languageName: 'Japanese',
    nativeLanguageName: '日本語',
    targetStance: 'hesitant_uncertain',
    voice: 'Kore',
    highGapFocus: true,
    script: 'ええと…はい、それで大丈夫です。うまくいくと思います。',
    romanization: 'Eeto... hai, sore de daijoubu desu. Umaku iku to omoimasu.',
    englishGloss: 'Um... yes, that is fine. I think it will go well.',
    ttsStyle: 'Speak in Japanese with strong, unmistakable hesitation, awkward mid-sentence pauses, shaky uncertain trailing pitch, and reluctant doubt—as if you are saying yes politely while seriously doubting the plan will work.',
    designNote: 'Once "um" is cleaned out, the text reads like confident agreement—only the pauses and trailing cadence reveal real doubt.'
  },
  {
    id: 'ja-urgent',
    languageCode: 'ja-JP',
    langTag: 'ja',
    languageName: 'Japanese',
    nativeLanguageName: '日本語',
    targetStance: 'urgent_warning',
    voice: 'Fenrir',
    highGapFocus: false,
    script: '待って！今はまだそれに触らないで、危ないから！',
    romanization: 'Matte! Ima wa mada sore ni sawaranaide, abunai kara!',
    englishGloss: 'Wait! Do not touch that right now, it is dangerous!',
    ttsStyle: 'Speak in Japanese with urgent, crisp, fast warning energy, sharp onset, and immediate concern to stop someone right away.',
    designNote: 'Rapid onset and raised vocal tension signal immediate caution even before words are parsed.'
  },
  {
    id: 'ko-refusal',
    languageCode: 'ko-KR',
    langTag: 'ko',
    languageName: 'Korean',
    nativeLanguageName: '한국어',
    targetStance: 'polite_refusal',
    voice: 'Aoede',
    highGapFocus: true,
    script: '어… 정말 좋은 생각이에요. 다음에 같이 꼭 해요.',
    romanization: 'Eo... jeongmal joeun saenggagieyo. Daeume gachi kkok haeyo.',
    englishGloss: 'Oh... that is a really great idea. Let us definitely do it together next time.',
    ttsStyle: 'Speak in Korean with unmistakable polite reluctance and a gentle brush-off—awkward pause after "어…", flat declining intonation, softly trailing off to politely refuse an invitation while keeping the words warm.',
    designNote: 'Literally glowing words ("great idea, definitely next time") mask a tactful refusal carried entirely by pacing and falling energy.'
  },
  {
    id: 'ko-reassurance',
    languageCode: 'ko-KR',
    langTag: 'ko',
    languageName: 'Korean',
    nativeLanguageName: '한국어',
    targetStance: 'warm_reassurance',
    voice: 'Puck',
    highGapFocus: false,
    script: '괜찮아요, 천천히 하셔도 돼요. 우리가 같이 차근차근 해결하면 돼요.',
    romanization: 'Gwaenchanayo, cheoncheonhi hasyeodo dwaeyo. Uriga gachi chageunchageun haegyeolhamyeon dwaeyo.',
    englishGloss: 'It is okay, you can take your time. We can work through it step by step together.',
    ttsStyle: 'Speak in Korean with calm, steady, genuinely warm reassurance, gentle unhurried pacing, and comforting tone.',
    designNote: 'Slow, even cadence and soft vocal contour communicate safety and calm across languages.'
  },
  {
    id: 'hi-skepticism',
    languageCode: 'hi-IN',
    langTag: 'hi',
    languageName: 'Hindi',
    nativeLanguageName: 'हिन्दी',
    targetStance: 'playful_skepticism',
    voice: 'Kore',
    highGapFocus: true,
    script: 'हाँ… हाँ बिल्कुल… सब एकदम बढ़िया चल रहा है। सच में, बहुत बढ़िया।',
    romanization: 'Haan... haan bilkul... sab ekdam badhiya chal raha hai. Sach mein, bahut badhiya.',
    englishGloss: 'Yes... yes totally... everything is going completely great. Really, very great.',
    ttsStyle: 'Speak in Hindi with thick, unmistakable dry sarcasm, scoffing skepticism, and deadpan eye-rolling disbelief—slow weary pauses after "हाँ…" and "बिल्कुल…", flat unimpressed tone, clearly teasing and NOT believing for a second that things are going great.',
    designNote: 'Screened free of English loanwords: literal text says everything is going great, while flat weary pauses and dry deadpan delivery signal skepticism.'
  },
  {
    id: 'hi-urgent',
    languageCode: 'hi-IN',
    langTag: 'hi',
    languageName: 'Hindi',
    nativeLanguageName: 'हिन्दी',
    targetStance: 'urgent_warning',
    voice: 'Orus',
    highGapFocus: false,
    script: 'रुको, अभी आगे मत बढ़ो! पहले नीचे देखो, वहां रास्ता बंद है!',
    romanization: 'Ruko, abhi aage mat badho! Pehle neeche dekho, wahaan raasta band hai!',
    englishGloss: 'Stop, do not step forward yet! Look down first, the path is blocked there!',
    ttsStyle: 'Speak in Hindi with brisk, urgent warning energy, alert and firm, trying to stop a friend immediately from stepping into trouble.',
    designNote: 'High vocal activation and crisp rhythmic breaks signal urgency immediately.'
  },
  {
    id: 'es-hesitant',
    languageCode: 'es-MX',
    langTag: 'es',
    languageName: 'Spanish',
    nativeLanguageName: 'Español',
    targetStance: 'hesitant_uncertain',
    voice: 'Zephyr',
    highGapFocus: true,
    script: 'Eh… sí, está bien, así nos va a salir muy bien todo.',
    romanization: null,
    englishGloss: 'Uh... yes, that is fine, everything is going to turn out very well for us like that.',
    ttsStyle: 'Speak in Mexican Spanish with heavy, unmistakable hesitation—long uneasy pause after "Eh…" and "está bien", wavering uncertain rising-then-falling pitch, sounding deeply doubtful even while saying the words "nos va a salir muy bien".',
    designNote: 'Screened free of English cognates ("perfecto/funciona" removed): cleaned text reads like cheerful reassurance, while pauses and hesitant pitch reveal real doubt.'
  },
  {
    id: 'es-reassurance',
    languageCode: 'es-MX',
    langTag: 'es',
    languageName: 'Spanish',
    nativeLanguageName: 'Español',
    targetStance: 'warm_reassurance',
    voice: 'Sulafat',
    highGapFocus: false,
    script: 'Tranquilo, no hay ninguna prisa. Tómate tu tiempo, lo vamos a resolver juntos.',
    romanization: null,
    englishGloss: 'Easy, there is no rush at all. Take your time, we are going to figure this out together.',
    ttsStyle: 'Speak in Mexican Spanish with a calm, grounded, warmly reassuring voice, relaxed tempo, and supportive gentleness.',
    designNote: 'Unhurried tempo and warm pitch contour signal steady support.'
  },
  {
    id: 'fr-skepticism',
    languageCode: 'fr-FR',
    langTag: 'fr',
    languageName: 'French',
    nativeLanguageName: 'Français',
    targetStance: 'playful_skepticism',
    voice: 'Erinome',
    highGapFocus: true,
    script: 'Ah oui, franchement, c’est une vraie réussite, chapeau bas.',
    romanization: null,
    englishGloss: 'Oh yes, honestly, that is a true achievement, hats off.',
    ttsStyle: 'Speak in French with heavy dry irony and playful skepticism—amused deadpan drawl on "vraie réussite" and dry sarcastic inflection on "chapeau bas", clearly teasing and unconvinced.',
    designNote: 'Screened free of English cognates ("succès/total/brillante/idée" removed): literal text reads as genuine praise, while dry cadence signals playful skepticism.'
  },
  {
    id: 'fr-refusal',
    languageCode: 'fr-FR',
    langTag: 'fr',
    languageName: 'French',
    nativeLanguageName: 'Français',
    targetStance: 'polite_refusal',
    voice: 'Despina',
    highGapFocus: false,
    script: 'C’est vraiment gentil de proposer… mais là, honnêtement, ça va être un peu compliqué.',
    romanization: null,
    englishGloss: 'That is really kind to offer... but right now, honestly, it is going to be a bit complicated.',
    ttsStyle: 'Speak in French with warm but clearly reluctant politeness—gentle pause after "proposer", soft apologetic drop in energy to decline tactfully.',
    designNote: 'Polite framing opens warmly, then pacing and pitch drop signal a tactful no.'
  }
];
