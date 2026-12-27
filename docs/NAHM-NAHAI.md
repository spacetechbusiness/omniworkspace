# NAHM / NAHAI: neural architecture for human–machine and human–AI interaction

Omni Workspace has two input channels: the hand (a camera) and the voice (a microphone). NAHM (Neural Architecture, Human–Machine) is the engine that turns what the hands and the voice do into actions on the board. NAHAI (Neural Architecture, Human–AI) is the same engine when the other party is an AI: the AI agent, the digital twin or the holo companion. In that case the engine decides what reaches the AI, what the AI may do, and what comes back for a person to approve.

It is written for developers and reviewers. The code is in [`packages/hands-voice/src/nahm/`](../packages/hands-voice/src/nahm/) and the tests are in [`packages/hands-voice/test/nahm.test.js`](../packages/hands-voice/test/nahm.test.js).

**What "neural" means here.** There is a real, small neural network: a hashed bag-of-features input, one hidden layer of 64 units and a softmax output. It classifies sentences into the app's actions. It is a pattern classifier trained on generated phrases. It is not a model of the brain, and nothing in the app claims to read minds or brain activity.

Contents

- [Architecture](#architecture)
- [The voice context](#the-voice-context)
- [The gesture context](#the-gesture-context)
- [Working memory](#working-memory)
- [Fusion: rules, network and context](#fusion-rules-network-and-context)
- [Contextual exercises](#contextual-exercises)
- [Human–AI (NAHAI)](#humanai-nahai)
- [Scientific grounding](#scientific-grounding)
- [Measured results](#measured-results)
- [Cost (Big-O)](#cost-big-o)
- [Extending the lexicon](#extending-the-lexicon)
- [Limits](#limits)
- [References](#references)

---

## Architecture

```
 SENSORS                PERCEPTION                    CONTEXT STREAMS              FUSION                 ACTION          FEEDBACK
 ───────                ──────────                    ───────────────              ──────                 ──────          ────────
 camera                 pose classifier (11 shapes)   gesture context              resolveSign(sign,app)
 21 landmarks/hand ───► swipe / clap / snap detectors ─► ring buffer of signs ───┐                        executor ──► toasts
 ~30 frames/s           One Euro filter (smoothing)    hold quality, errors     │                        (one place    calendar review
                                                                                ├─► decide(text, app) ──► that acts)   companion speech
 microphone             speech recognizer (text)      voice context            │     rules  ⊕            │            Voice actions log
                        the words heard ─────────────► rule parse + network ────┤     network ⊕          │
                                                       probabilities            │     app priors ⊕       ▼
                                                                                │     working memory   working memory ◄─┘
 app state ────────────────────────────────────────► app context ──────────────┘   (last 4 actions)
 (focused app, pending meetings, twin waiting,
  palette, mind gym, action mode)
```

- **Perception** lives in the gesture module (`gestures.js`). It turns raw landmarks and sound into named events: a pose, a held sign, a swipe, a clap, a snap. A One Euro filter steadies each hand's position first, and on screen the cursor glides between camera frames (`apps/web/src/input/glide.js`); that smoothing changes only the picture, not where a press lands.
- **Context** is three streams:
  - gesture: what the hands did recently;
  - voice: what was said, read two ways;
  - app: what is on screen and what is waiting.
- **Fusion** combines them into one decision. When it is not sure, it asks.
- **Action** always goes through the app's single executor, so a gesture, a sentence and a keyboard command share the same checks: edition, packs and channel.

## The voice context

A sentence is read two ways at once.

1. **The rule parser** (`commands.js`, `parseCommand`) is exact. It fills slots: who, which day, what time and time zone, how long, what text. It knows the app's precise grammar, for example "lock box Q3" or "schedule … every monday".
2. **The neural intent model** (`nahm/model.js`) is tolerant of wording people actually use, such as "could you pop open my calendar thing", "jot this down: buy milk" or "arrange a call with Sam tomorrow at 10".

The model is trained on the **lexicon** (`nahm/lexicon.js`). The lexicon holds 82 action classes, covering 48 executor intents. Each class has:
- verb synonyms;
- object synonyms;
- sentence forms ("i have {o} with {person} {day} {time}");
- slot examples (people, days, times with time zones, note texts, packs, live feeds);
- polite openings and closings ("could you …", "… please").

Multiplying these out gives 209,350 combinations. Sampled evenly, that yields 41,216 unique phrases. Each class also has one **canonical sentence** that the rule parser is guaranteed to read as that class; the tests check all 82. The canonical sentence is how the network's answer gets its slots filled. When the network says "this is a schedule", the engine:
1. takes the class's own verb off the sentence ("arrange …");
2. puts the canonical verb in front ("schedule a call with Sam tomorrow at 10");
3. lets the rule parser fill the slots.

The answer is accepted only if the rule parser then agrees.

**Network details**

- **Features.** Hashed into 4,096 buckets with FNV-1a, using word unigrams, word bigrams and character trigrams of every word. Values are scaled by 1/√n. Character trigrams make misspellings and new word forms ("calender", "stickies") land near known ones.
- **Layers.** 4,096 → 64 ReLU → 82 softmax, about 268,000 weights (1.1 MB as 32-bit floats).
- **Training.** Plain stochastic gradient descent on cross-entropy, 3 epochs over a stratified sample of 80 phrases per class (6,560 sentences). A fixed seed makes the weights identical on every run. The first-layer update is sparse: only the rows of the active features change.
- **Size and reuse.** Weights serialise to typed arrays (`serialize()` / `IntentModel.deserialize()`). The app can therefore ship pre-trained weights, or train once on first use and cache them (`getModel()`).

## The gesture context

Perception names the event. The gesture context decides what it means **here and now** (`resolveSign(sign, app)`).

| Sign | Means |
|---|---|
| 👍 thumbs up | approve what is waiting: a meeting under review, then the twin's job, then close the palette |
| 👎 thumbs down | undo (the whole last voice batch, within two minutes) |
| ✌ two fingers | new sticky note |
| three fingers | open tasks |
| 🤘 index + little finger | open the notepad |
| little finger | open the calendar |
| 🤙 thumb + little finger | listen once |
| swipe left / right | previous / next window |
| swipe up | arrange in a grid |
| swipe down | fold the focused window away |
| clap | voice to action on / off |

While the mind gym runs, signs are its answers (`gym-answer`); swipes and claps still act on the board. Every event goes onto a fixed-size timeline (a ring buffer of 32). The engine reads that timeline for hold quality and for a burst of undos (see [contextual exercises](#contextual-exercises)).

## Working memory

The engine keeps the **last four actions**, matching the 3–5 chunks people hold in working memory (Cowan 2001). That is enough for natural follow-ups, and short enough that an old action never comes back by surprise.

| Said after an action | Becomes |
|---|---|
| "do that again", "one more", "and another one" | the last action, repeated |
| "cancel that", "scratch that" | undo |
| "make it 4 pm", "move it to friday", "make it for 45 minutes" | `reschedule` of the last meeting (time, day, length) |

When the meeting has left working memory (four newer actions), "make it 4 pm" no longer reschedules it.

## Fusion: rules, network and context

`ContextEngine.decide(text, app)`:

1. **Working memory first.** Follow-ups (above) resolve against the last four actions.
2. **Read the sentence twice with the rules:** as said, and without polite words ("could you … please", "hey omni …"). Anchored rules often match only the plain form.
3. **Rank every class with the network**, multiplied by **priors from the app's state**, then renormalised:
   - a focused calendar raises scheduling 1.6×;
   - focused tasks raise task actions 1.6×;
   - a focused note raises notes 1.4×;
   - a meeting waiting for review raises approve and reject 2×;
   - a twin waiting raises approval 2×.
4. **A rule reading the network agrees with wins.**
5. **A confident rule (≥ 0.9) stands.** Two exceptions:
   - The network is near-certain (p ≥ 0.95, margin ≥ 0.85) **and** the rule is one of the broad catch-alls ("save", "chart", "stack view", "show all", "arrange" …). Exact rules the network has no class for always stand: lattice lock, templates, layouts by category.
   - The rule read a question for the AI only from the wake words "hey omni". That is how people address the app, so it is weak evidence.
6. **A confident network reading** (p ≥ 0.55, margin ≥ 0.15) is rewritten for the rule parser, which fills the slots. It is accepted only if the parser agrees. Slot-free classes ("what time is it") need no rewrite.
7. **Otherwise, ask:** `{intent: 'clarify', options: [two best]}`. The interface asks instead of guessing (next section). A focused note keeps free speech as dictation unless the network is very sure (0.8).

Every decision says where it came from (`source`: memory, rules, model or clarify), with its confidence and the two best alternatives.

### When Omni is not sure: pick, rephrase, then simple phrases

The app only sends a sentence to the engine when the exact rules read no command in it. The rule parser stays fast and exact, and the model loads as its own lazy 32 kB chunk, trained when the browser is idle after launch. When the engine is unsure:

1. **The 3 likeliest readings appear** as numbered chips above the dock (`ContextEngine.suggest(text, app, 3)`). Each one is either:
   - **ready to run:** the person's own words re-read under that reading, or a reading that needs no details;
   - **in need of details:** it shows an example to say, such as "schedule a meeting with Priya tomorrow at 3 pm".
2. **The person picks one, or says it another way.** To pick, they tap a chip or say "the first one", "number 2" or "option three".
3. **Up to 3 tries in a row** (within 3 minutes) show new suggestions, labelled "try n of 3".
4. **On the 4th miss, Omni stops guessing.** It asks for **short, simple English phrases**, one action at a time, spoken a little slowly. It lists a few, each with how it sounds, for example "open calendar" (OH-pun · KAL-un-der). Speech recognisers hear short, common words best. Tapping a phrase runs it.
5. **Any command that runs clears the count.**

**A guess never removes anything.** The network may be confident about cancel, reject, delete, close, clear, reset or undo, but a guess of one of these always goes to the suggestions instead of running. "Cancel that" still undoes, because working memory reads it, not a guess.

## Contextual exercises

`suggestBreak()` and `ContextEngine.breakHint()` suggest an optional, short exercise when the context calls for one. They never force it, and suggest at most once every 20 minutes:

| Context | Suggestion |
|---|---|
| four or more undos or refusals in two minutes | **calm**: one minute of slow breathing (about 6 a minute), opening and closing the hand, with a feeling check before and after |
| about 50 minutes without a pause | **mirror**: a two-hand movement round, then a look into the distance |
| 25+ minutes and a couple of slips | **memory**: a quick sign-sequence round to refocus |

The 50- and 25-minute points are design choices for a gentle rhythm. They are not thresholds taken from a study. The exercises themselves are in the Assistant's mind gym (`apps/web/src/learn/mindgym.js`). There are three:
- **Memory:** an adaptive sign sequence that grows by one after a perfect round and shrinks after two misses.
- **Mirror:** a two-hand pattern.
- **Calm:** the breath.

Before each answer the person rates how sure they are. The gym reports how well confidence matched results (calibration), which is a measure of metacognition.

## Human–AI (NAHAI)

When the action goes to an AI, the same engine applies three extra rules:
- **The person stays in the loop.** Spoken meetings open the calendar with the exact day and time understood, plus the words heard. Nothing is booked until the person approves by voice, by 👍 or by tapping. The twin asks before it finishes a job unless told to work on its own.
- **One decision point.** The AI agent, the twin and the companion act only through the executor, with the same pack and channel checks as a person's own commands.
- **Uncertainty is shown, not hidden.** A clarify result goes to the person, not to the AI.

## Scientific grounding

Each design choice follows a well-established finding. The claims are stated as narrowly as the evidence allows.

| Design choice | Finding it rests on |
|---|---|
| Hands and voice together, each for what it does best (hands: where; voice: what) | Bolt's "Put-that-there" (1980) showed pointing plus speech as a natural interface. Oviatt (1999) found that people mix modalities by choice, and that combining them lets each correct the other's recognition errors (mutual disambiguation). |
| Fusion of rules, network and context, and asking when unsure | Oviatt (1999): multimodal fusion lowers error rates compared with either channel alone. Nielsen's heuristics (1994): show system status and prevent errors before they happen. |
| Four-item working memory for follow-ups | Cowan (2001): working memory holds about 3–5 chunks. |
| Start minimal; add packs only when needed | Hick (1952) and Hyman (1953): choice time grows with the logarithm of the number of options, so fewer visible choices mean faster choosing. |
| Large air-touch targets, dwell rings, the orb in a corner | Fitts (1954): movement time grows with distance and shrinks with target size. |
| Gestures as part of thinking, not only control | Goldin-Meadow et al. (2001) and Goldin-Meadow & Wagner (2005): gesturing while explaining lightens the load on working memory. |
| Memory sequence with an adaptive span | Span tasks are a standard measure of short-term memory; adapting the length keeps the task neither too easy nor too hard. |
| Honest about "brain training" | Jaeggi et al. (2008) reported gains from working-memory training. Later meta-analyses (Melby-Lervåg & Hulme 2013) and a large review (Simons et al. 2016) found that training improves the trained task and close variants, but transfer to general intelligence or everyday cognition is not established. The mind gym therefore says it practises memory, focus and calibration, not that it raises intelligence. |
| Confidence rating and calibration score | Fleming & Lau (2014): metacognition can be measured as how well confidence tracks accuracy. |
| Slow breathing at about 6 a minute with the hand | Lehrer & Gevirtz (2014) and Zaccaro et al. (2018): slow breathing near 6 breaths a minute raises heart-rate variability and is associated with calmer states. |
| Naming the feeling before and after the calm drill | Lieberman et al. (2007): putting feelings into words (affect labelling) reduces emotional reactivity. |
| Feature hashing for the network | Weinberger et al. (2009): hashed features keep a fixed, small model whatever the vocabulary. |

None of this is medical advice, diagnosis or treatment. The exercises are optional, short and private: nothing about them leaves the device.

## Measured results

Measured in Node 24 on the development machine, with the defaults in `model.js`.

On 2026-12-27 the six security classes (owner only on and off, register voice, register hand, lock the app, open LifePass) left the lexicon. The counts, the held-out accuracy and the paraphrases below were measured again after that. The varied-phrasings row and the timings are from 2026-12-26, on the earlier 88-class lexicon, and have not been measured again.

| Measure | Result |
|---|---|
| Classes / executor intents | 82 / 48 |
| Combinations / unique phrases in the lexicon | 209,350 / 41,216 |
| Training sentences, epochs, time | 6,560, 3 epochs, about 0.8 s (1–1.5 s inside the test run; slower when the machine is busy) |
| Network accuracy on held-out lexicon phrases (not in the training sample) | 99.8 % |
| Network accuracy on 22 hand-written paraphrases not in the lexicon | 22 / 22 |
| Varied phrasings read correctly, **rules alone** vs **fused engine** (3,520 phrases, every class of the earlier 88-class lexicon) | 36.8 % vs **98.0 %** |
| Correct rule readings the fusion broke | 0 |
| Help-screen examples whose meaning changed | 0 (only three non-command fragments; one, "weekly standup every monday at 9", now schedules as intended) |
| One network prediction | about 27 µs |
| One decision (rules + network + rewrite) | about 0.07–0.12 ms |

## Cost (Big-O)

Notation: n = words in a sentence, a = active features (about 40 for a short sentence), H = 64 hidden units, C = 82 classes, D = 4,096 buckets, k = phrases generated.

| Operation | Time | Memory |
|---|---|---|
| `features(text)` | O(n) | O(a) |
| `IntentModel.predict` | O(a·H + H·C + C log C) | O(H + C) per call |
| `IntentModel.train` | O(epochs · N · (a·H + H·C)), sparse first-layer update | O(D·H + H·C) weights |
| `expandLexicon` (generator) | O(1) per phrase | O(base phrases of one class) |
| `LEXICON_STATS` (first read) | O(k) | O(k) once, cached |
| `ContextEngine.decide` | O(n) rules + one prediction + at most a few re-parses | O(1) besides the model |
| `resolveSign`, `Ring.push`, `suggestBreak` | O(1) | O(1); ring O(32) |
| Working memory | O(1) push, O(4) lookup | 4 actions |

## Extending the lexicon

1. Add a class to `INTENT_GRAMMAR` in `lexicon.js` with:
   - `id` and `match` (the fields `parseCommand` returns);
   - a `canonical` sentence;
   - a `prefix`, for slot rewrites;
   - `verbs`, `objects` and `forms`, or a `fixed` list for slot-free commands.
2. If the canonical sentence does not yet parse, teach `parseCommand` first. The test *every canonical sentence parses to its intent* fails until it does.
3. Add slot examples to `SLOTS` if the class needs a new kind of slot.
4. Run `npm test` in `packages/hands-voice`. The network retrains in about a second, with the same seed and the same result every time.

## Limits

- The network knows only the 82 classes in the lexicon. Anything else stays with the rule parser, or comes back as clarify or dictation.
- The lexicon is English. Other languages need their own grammar.
- Priors and thresholds are hand-set and validated on generated phrases, not on recorded speech from many people. Real speech-recognition errors (homophones, cut-off words) are only partly covered by the character trigrams.
- Working memory is per session and is not saved.
- The contextual exercises are suggestions with fixed, simple rules. They do not read emotion and do not diagnose anything.

## References

- Bolt, R. A. (1980). "Put-that-there": Voice and gesture at the graphics interface. *Computer Graphics (SIGGRAPH '80)*, 14(3), 262–270.
- Cowan, N. (2001). The magical number 4 in short-term memory: A reconsideration of mental storage capacity. *Behavioral and Brain Sciences*, 24(1), 87–114.
- Fitts, P. M. (1954). The information capacity of the human motor system in controlling the amplitude of movement. *Journal of Experimental Psychology*, 47(6), 381–391.
- Fleming, S. M., & Lau, H. C. (2014). How to measure metacognition. *Frontiers in Human Neuroscience*, 8, 443.
- Goldin-Meadow, S., Nusbaum, H., Kelly, S. D., & Wagner, S. (2001). Explaining math: Gesturing lightens the load. *Psychological Science*, 12(6), 516–522.
- Goldin-Meadow, S., & Wagner, S. M. (2005). How our hands help us learn. *Trends in Cognitive Sciences*, 9(5), 234–241.
- Hick, W. E. (1952). On the rate of gain of information. *Quarterly Journal of Experimental Psychology*, 4(1), 11–26.
- Hyman, R. (1953). Stimulus information as a determinant of reaction time. *Journal of Experimental Psychology*, 45(3), 188–196.
- Jaeggi, S. M., Buschkuehl, M., Jonides, J., & Perrig, W. J. (2008). Improving fluid intelligence with training on working memory. *PNAS*, 105(19), 6829–6833.
- Lehrer, P. M., & Gevirtz, R. (2014). Heart rate variability biofeedback: How and why does it work? *Frontiers in Psychology*, 5, 756.
- Lieberman, M. D., Eisenberger, N. I., Crockett, M. J., Tom, S. M., Pfeifer, J. H., & Way, B. M. (2007). Putting feelings into words: Affect labeling disrupts amygdala activity in response to affective stimuli. *Psychological Science*, 18(5), 421–428.
- Melby-Lervåg, M., & Hulme, C. (2013). Is working memory training effective? A meta-analytic review. *Developmental Psychology*, 49(2), 270–291.
- Nielsen, J. (1994). Enhancing the explanatory power of usability heuristics. *Proceedings of CHI '94*, 152–158.
- Oviatt, S. (1999). Ten myths of multimodal interaction. *Communications of the ACM*, 42(11), 74–81.
- Oviatt, S. (1999). Mutual disambiguation of recognition errors in a multimodal architecture. *Proceedings of CHI '99*, 576–583.
- Simons, D. J., Boot, W. R., Charness, N., Gathercole, S. E., Chabris, C. F., Hambrick, D. Z., & Stine-Morrow, E. A. L. (2016). Do "brain-training" programs work? *Psychological Science in the Public Interest*, 17(3), 103–186.
- Weinberger, K., Dasgupta, A., Langford, J., Smola, A., & Attenberg, J. (2009). Feature hashing for large scale multitask learning. *Proceedings of ICML 2009*, 1113–1120.
- Zaccaro, A., Piarulli, A., Laurino, M., Garbella, E., Menicucci, D., Neri, B., & Gemignani, A. (2018). How breath-control can change your life: A systematic review on psycho-physiological correlates of slow breathing. *Frontiers in Human Neuroscience*, 12, 353.
