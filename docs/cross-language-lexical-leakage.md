# Cross-Language Lexical Leakage: Words Listeners Understand Without Knowing the Language

> **Research4Humans Methods Note** (Prepared Dec 31, 2026 — for *Without the Words* and January 2027 cross-language dissertation prep)

When testing *"what can a listener understand from a voice when they don't speak the language?"*, **unintended lexical transparency** is a major confound. Even when a participant does not speak the target language, specific words leak literal meaning through shared roots, global loanwords, or universal acoustic forms.

Below is a practical taxonomy of cross-linguistically transparent words to **screen out** when building blind prosody stimuli (or to **manipulate systematically** as an experimental variable), along with key references for a methods section.

---

## 1. The Four Categories of Cross-Linguistic Lexical Leakage

### A. Cognates & Internationalisms (Shared Etymology)
Words sharing obvious phonological and semantic form across related languages (especially Indo-European pairs like English ↔ Spanish / French / German / Italian / Portuguese):
- **High-leakage examples (English ↔ Spanish / French):**
  - *Spanish:* `perfecto`, `funciona`, `plan`, `idea`, `problema`, `normal`, `imposible`, `excelente`, `total`, `minuto`, `favor`, `terrible`, `fantástico`
  - *French:* `formidable`, `total`, `brillante`, `idée`, `problème`, `parfait`, `impossible`, `normal`, `minute`, `horrible`, `super`, `difficile`
- **Design rule for R4H stimuli:** For English-speaking listeners, prefer everyday **non-cognate native phrasing** (e.g., Spanish *sale bien / ya verás* instead of *funciona perfecto*; French *réussite / chapeau bas* instead of *succès total / brillante idée*).

### B. Modern Loanwords & Global Borrowings (Especially in Non-Indo-European Languages)
Even across completely unrelated language families, everyday modern speech borrows heavily from English:
- **Japanese (Katakana loanwords):** `プラン (plan)`, `オーケー (OK)`, `スタート (start)`, `チェック (check)`, `キャンセル (cancel)`, `ストレス (stress)`, `タイミング (timing)`, `テスト (test)`, `トラブル (trouble)`
- **Korean (Konglish / English loanwords):** `플랜 (plan)`, `오케이 (OK)`, `타임 (time)`, `체크 (check)`, `스트레스 (stress)`, `스타트 (start)`, `문제/이슈 (issue)`
- **Hindi (Hinglish borrowings):** `प्लान (plan)`, `टाइम (time)`, `प्रॉब्लम (problem)`, `ऑलराइट (alright)`, `ओके (OK)`, `सॉरी (sorry)`, `ट्राई (try)`, `चांस (chance)`
- **Design rule:** Screen every non-Indo-European script for English loanwords (in our own Day 1 prototype, Hindi `प्लान` ["plan"] was an immediate real-world catch!). Replace with native equivalents (e.g., Hindi `एकदम सही तरीके से` instead of `प्लान के हिसाब से`).

### C. Near-Universal Interjections & Conversational Repair Particles
Some vocalizations show remarkable cross-linguistic convergence even across unrelated language families:
- **Repair initiators:** *"Huh?"* (`huh?`, `eh?`, `ha?`, `えっ?`, `어?`, `हाँ?`) — Dingemanse, Torreira & Enfield (2013) documented this across 31 diverse languages on five continents.
- **Affective / attentional interjections:** `oh`, `ah`, `wow / wah (वाह)`, `shh`, `hey`, `mm-hmm / uh-huh`, laughter, sighs, sharp intakes of breath.
- **Research nuance:** Unlike cognates or loanwords, interjections sit right on the **border between words and prosody**. Rather than always banning them, decide explicitly whether your research question includes vocalized hesitation markers (`えっと`, `어`, `eh`) as part of paralinguistic delivery (which `smart` STT strips out!) or isolates pure pitch/rhythm over content words.

### D. Sound Symbolism, Iconicity & Ideophones
Even with zero shared history, certain phoneme–meaning mappings carry above-chance cross-linguistic transparency:
- **Size / shape / sharpness symbolism:** *Bouba/Kiki* (rounded back vowels & sonorants vs. unvoiced stops & front vowels), high front vowels (`/i/`) associated with smallness/sharpness vs. low back vowels (`/a, o, u/`) with largeness/heaviness.
- **Action & sensory ideophones:** Onomatopoeia and mimetics (especially rich in Japanese *giongo/gitaigo* and Korean ideophones) where acoustic envelope mirrors physical dynamics (sharpness, abruptness, repetition).

---

## 2. How Prior Studies Handle Lexical Leakage (For Your Methods Section)

| Strategy | Classic Precedent | Strength | Trade-off |
| :--- | :--- | :--- | :--- |
| **Pseudo-speech / nonsense utterances** | GEMEP corpus (*"Nekal ibam soud molen!"*, Bänziger et al., 2012) | Zero lexical leakage for any language group | Lower ecological validity; actors can sound theatrical rather than conversational |
| **Low-pass audio filtering (~400 Hz)** | Scherer et al. content-filtered speech | Preserves F0 pitch contour & rhythm while masking phonemes | Removes voice quality / spectral timbre cues (breathiness, creak, sharpness) |
| **Cognate- & loanword-screened natural speech** *(R4H approach)* | Cross-language natural prosody recognition (Pell et al., 2009; Laukka et al., 2013) | High ecological validity + preserves full voice quality | Requires explicit screening for cognates, loanwords, and listener language background |

---

## 3. Practical Screening Checklist & Open Resources to Cite

When creating or auditing stimuli for a paper:
1. **Ask listeners which languages they recognize/speak** (even basic exposure) to separate truly unfamiliar listeners from partial-comprehension listeners.
2. **Run a cognate/loanword screen** using normalized Levenshtein similarity between each stimulus word and English (or the listener's L1).
   - **CogNet** (Batsuren et al., 2019, ACL): Large open multilingual cognate database across 338 languages.
   - **Schepens, Dijkstra & Grootjen (2012)**, *Journal of Memory and Language*: Orthographic/phonological cognate similarity norms across European languages.
   - **World Loanword Database (WOLD)** (Haspelmath & Tadmor, 2009): Borrowability ratings across 41 languages (shows which semantic fields borrow most heavily — e.g., tech/modern concepts vs. core body/kinship/spatial words from the **Leipzig–Jakarta** & **Swadesh** lists).
   - **Dingemanse, Torreira & Enfield (2013)**, *PLOS ONE*: *"Is 'Huh?' a Universal Word?"*
   - **Blasi et al. (2016)**, *PNAS*: *"Sound–meaning association biases evidenced across thousands of languages."*
   - **Ćwiek et al. (2022)**, *Phil. Trans. R. Soc. B*: *"The bouba/kiki effect is robust across cultures and writing systems."*
3. **Pair with a "Transcript-Only vs. Audio-Only" check (our Transcript Gap metric):** Even before running human pilots, running `gemini-decision-2` on cleaned text vs. raw audio instantly flags scripts where lexical wording alone already gives away the pragmatic stance!
