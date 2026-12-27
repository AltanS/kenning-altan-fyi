# What we know about the models of the tutor

A learner chooses the model: a file on the device, the model of the browser, a server at home, or a provider with their own account. We cannot test them all, and a model makes mistakes that a learner cannot see. So the app says what our tests found, in one line under the model, and takes nothing away.

**A test result is information and closes nothing.** Until December 2026 it decided more: a use that failed was not in the build, and one that passed waited for a person who signed. Now every use is offered with every model, and the line under it is the honest part.

| Standing | What the line says |
|---|---|
| `read` | who read the answers in this language, and how many were wrong |
| `judged` | that two AI judges read them, how many were wrong, and that no person has read them |
| `weak` | "Weak here", with the numbers |
| `untested` | that we have not tested it in this language |

The limits of `judged` are `TEST_LIMITS`. Two judges who do not know the origin read at least 60 outputs. At most 3 in 100 may be wrong (below 100 outputs: at most one), at most 10 in 100 odd. `scripts/ai-gates` counts an output when one judge objects, `scripts/tutor-bench` takes the mean of the two. The judges are language models. They agree with each other, and that is consistency, not truth.

**The way of asking is data.** `ASK_TABLE` in `app/lib/ai/tutor/ask-table.ts` has a row for every use and every class of model: small, middle, capable. `MODEL_ROWS` puts a family of models into a class. A model that no row knows is small on the learner's own hardware and middle anywhere else, and the learner can say otherwise. A result counts only for the way of asking that was tested, so a new row starts at `untested`.

**What code holds, whatever a test says:**

1. No model writes the review calendar.
2. No model gives a verdict on an answer. The checker does.
3. No text of a model becomes a word in practice without a tap of the learner.
4. The guards that stop real harm stay for every class: an empty text, markup, thoughts, the wrong language, a text that is too long.

**Course mode has no such line.** A course has checks of its own, and its page says which ones were made and which model wrote it (`docs/own-courses.md`). A small model gets a warning before it writes one.

## What we measured, 2026-12-27

Nine models behind OpenRouter, asked with the code, the prompts and the guards of the app. Each cell is wrong/odd in 100 outputs that a learner would see, the mean of two blind judges (Claude Opus 5.6 and GPT 6.2 Sol). An output that a guard refused is not in it, because no learner sees it.

| Use | Class | en | de | tr | es |
|---|---|---|---|---|---|
| Another way to say it | capable | 5/1 | 3/6 | 4/5 | 3/3 |
| Another way to say it | middle | 10/4 | 9/5 | 16/8 | 7/3 |
| Another way to say it | small | 5/2 | 5/4 | 17/8 | 8/1 |
| Could mine be right too? | capable | 3/0 | 1/0 | 4/0 | 3/1 |
| Could mine be right too? | middle | 6/1 | 5/0 | 9/0 | 8/1 |
| Could mine be right too? | small | 4/2 | 7/3 | 10/3 | 3/3 |
| The parts of a sentence | capable | 4/0 | 2/2 | 13/4 | 3/1 |
| The parts of a sentence | middle | 2/1 | 4/3 | 12/5 | 4/4 |
| The parts of a sentence | small | 6/7 | 4/7 | 15/11 | 5/6 |
| More examples | capable | 1/3 | 0/0 | 1/3 | 0/0 |
| More examples | middle | 2/5 | 2/5 | 3/4 | 2/3 |
| More examples | small | 4/11 | 7/11 | 12/14 | 4/7 |
| The second translation | capable | 0/1 | 0/3 | 4/3 | 0/0 |
| The second translation | middle | 1/1 | 1/5 | 4/7 | 1/2 |
| The second translation | small | 1/3 | 7/6 | 6/20 | 2/4 |
| A line of a talk | capable | 5/10 | 3/14 | 3/14 | 4/16 |
| A line of a talk | middle | 9/24 | 10/29 | 11/27 | 11/28 |
| A line of a talk | small | 13/29 | 13/33 | 17/41 | 15/32 |

Capable is Claude Sonnet 5.6. Middle is Gemini 3.8 Flash, Gemma 4 26B and 31B, Mistral 5 Flash and Qwen 3.8 27B. Small is Ministral 3 8B and 14B and Qwen 3.5 9B. In the talk the small class has Gemma 4 E4B (gpu) on the device too.

**What it says:**

- **Turkish is the weak language of every class,** most of all in the parts of a sentence. 12 to 15 in 100 are wrong there, for the capable model too.
- **More examples and the second translation are the good ones:** at most 4 in 100 wrong from the middle class up. On the tuned items, small-model prompts brought Turkish wrong rates down from 26 to 10 (second look), 27 to 6 (second translation), and 16 to 12 (more examples). On an unseen holdout set of 120 items (3 small models, blind judged), gains were smaller and still real: second translation into German fell from 29.8% to 12.0% wrong (31/104 to 12.5/104), second translation into Turkish from 28.7% to 21.5% (41/143 to 30.5/142), and Turkish more examples from 22.3% to 18.9% (47.5/213 to 40/212).
- **The two moves after a talk are the hard ones.** In the middle class the reason is the weak part: 4 to 9 in 100 reasons are wrong, depending on the judge, and 3 to 4 in 100 of the new lines. A small model is not asked for a reason, so it looks better there than it is: about 8 in 100 of its new lines are wrong.
- **The talk is over the limits for every model that was measured,** and more often because a line is odd than because it is wrong.

### By model

Counts, not percent: wrong/odd of the outputs that were read. Bold is within the limits, and the app says `judged`. The rest is `weak`. The models of one family share the questions and have one line in the app.

**Another way to say it** (`corrections`). 90 lines with a known fault and 36 right ones per language, in talks of seven lines. A sample was read.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | 4/1 of 77 | 2/4 of 70 | 3/4 of 74 | 2/2 of 69 |
| middle | Gemini 3.8 Flash | 7/2 of 75 | 4/4 of 73 | 8/4 of 78 | 4/2 of 80 |
| middle | Gemma 4 26B and 31B | 9/3 of 77 | 9/4 of 69 | 21/11 of 84 | 8/3 of 67 |
| middle | Mistral 5 Flash | 5/3 of 68 | 3/3 of 60 | 8/5 of 71 | 5/1 of 60 |
| middle | Qwen 3.8 27B | 8/4 of 67 | 8/3 of 60 | 11/3 of 68 | 3/1 of 60 |
| small | Ministral 3 8B and 14B | 6/2 of 98 | 4/3 of 90 | 12/6 of 73 | 8/2 of 96 |
| small | Qwen 3.5 9B | 3/2 of 81 | 4/3 of 77 | 13/6 of 75 | 6/0 of 71 |

Code knows the right answer for the 90 lines. No model but the small ones changed a line that was right already (Ministral 4 times, Qwen 9B 9 times). The faults that were mended with a sentence of our key, of 90, or of 180 for the two families with two models:

| Models | en | de | tr | es |
|---|---|---|---|---|
| Claude Sonnet 5.6 | 87 | 89 | 82 | 83 |
| Gemini 3.8 Flash | 88 | 89 | 83 | 86 |
| Gemma 4 26B and 31B | 169 | 177 | 146 | 170 |
| Mistral 5 Flash | 88 | 84 | 79 | 85 |
| Qwen 3.8 27B | 83 | 77 | 71 | 80 |
| Ministral 3 8B and 14B | 165 | 137 | 73 | 145 |
| Qwen 3.5 9B | 85 | 72 | 56 | 74 |

**Could mine be right too?** (`second-look`). 80 pairs per language: 40 answers that are right too, 30 with a fault and 10 with another meaning. A sample was read.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | 2/0 of 75 | **1/0 of 73** | 3/0 of 70 | 2/1 of 71 |
| middle | Gemini 3.8 Flash | 3/0 of 67 | 3/0 of 69 | 4/0 of 70 | 3/0 of 69 |
| middle | Gemma 4 26B and 31B | 6/0 of 67 | 3/0 of 63 | 6/0 of 61 | 6/2 of 61 |
| middle | Mistral 5 Flash | 3/0 of 63 | 2/0 of 60 | 5/1 of 60 | 3/0 of 60 |
| middle | Qwen 3.8 27B | 5/2 of 66 | 4/0 of 62 | 7/0 of 60 | 7/0 of 63 |
| small | Ministral 3 8B and 14B | 5/2 of 102 | 6/5 of 104 | 13/5 of 98 | 5/4 of 106 |
| small | Qwen 3.5 9B | 2/2 of 71 | 6/1 of 74 | 3/0 of 62 | **1/2 of 73** |

Code knows the answer here too. No model of the capable and the middle class said yes to more than one wrong answer in a language. Ministral did so for 25 of 80 in Turkish. Most of what the judges call wrong is the sentence of explanation, 3 to 10 in 100 in the middle class. In the first tries 30 to 60 in 100 of the explanations of small models were false, so for the small class code writes that sentence, and the model only says yes or no.

**The parts of a sentence** (`sentence-parts`). 90 sentences per language, 30 with a translation into each of the other three.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | 4/0 of 89 | 2/2 of 89 | 11/3 of 83 | 3/1 of 88 |
| middle | Gemini 3.8 Flash | 2/0 of 82 | 3/1 of 81 | 12/3 of 84 | 4/2 of 78 |
| middle | Gemma 4 26B and 31B | **0/1 of 85** | 4/2 of 87 | 8/5 of 80 | 2/2 of 83 |
| middle | Mistral 5 Flash | 3/1 of 88 | 2/1 of 88 | 9/2 of 81 | 2/3 of 89 |
| middle | Qwen 3.8 27B | 3/2 of 72 | 4/5 of 85 | 10/6 of 77 | 5/5 of 85 |
| small | Ministral 3 8B and 14B | 3/10 of 77 | 3/10 of 83 | 13/10 of 68 | 4/7 of 81 |
| small | Qwen 3.5 9B | 6/1 of 79 | 3/1 of 82 | 7/5 of 66 | 4/2 of 79 |

When the model matches words that are not in the sentence, or nothing at all, a guard refuses the answer and the learner sees none. That happened to 1 to 20 in 100 sentences, and with the small models in Turkish to 24 to 27.

**More examples** (`more-examples`). 36 phrases per language, two new sentences each.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | **1/2 of 71** | **0/0 of 72** | **1/2 of 72** | **0/0 of 72** |
| middle | Gemini 3.8 Flash | 3/2 of 72 | **1/3 of 72** | **1/1 of 72** | **1/2 of 71** |
| middle | Gemma 4 26B and 31B | 2/4 of 72 | 2/2 of 72 | 3/3 of 72 | **0/4 of 71** |
| middle | Mistral 5 Flash | **0/4 of 72** | **0/2 of 72** | 2/2 of 72 | **1/1 of 71** |
| middle | Qwen 3.8 27B | **1/4 of 72** | 2/7 of 72 | 4/5 of 72 | 3/2 of 72 |
| small | Ministral 3 8B and 14B | 5/10 of 72 | 7/9 of 71 | 12/14 of 72 | 2/6 of 72 |
| small | Qwen 3.5 9B | **1/6 of 72** | 3/7 of 70 | 5/5 of 67 | 3/4 of 69 |

**The second translation** (`second-translation`). 72 sentences into each language, 24 from each of the other three.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | **0/1 of 72** | **0/2 of 72** | 3/2 of 72 | **0/0 of 72** |
| middle | Gemini 3.8 Flash | **0/0 of 69** | **0/4 of 70** | 2/2 of 71 | **1/1 of 71** |
| middle | Gemma 4 26B and 31B | **1/0 of 72** | 2/3 of 72 | 4/6 of 72 | **1/3 of 72** |
| middle | Mistral 5 Flash | **0/2 of 72** | **0/4 of 72** | **1/2 of 72** | **1/1 of 72** |
| middle | Qwen 3.8 27B | **1/0 of 72** | 2/2 of 72 | 5/9 of 72 | **1/2 of 72** |
| small | Ministral 3 8B and 14B | **1/2 of 72** | 7/4 of 71 | 4/16 of 71 | **1/4 of 72** |
| small | Qwen 3.5 9B | **0/2 of 72** | 3/5 of 71 | 4/13 of 72 | 2/2 of 72 |

**A line of a talk** (`talk-scene`). Single turns and whole talks in the scenes of the app.

| Class | Models | en | de | tr | es |
|---|---|---|---|---|---|
| capable | Claude Sonnet 5.6 | 8/16 of 156 | 4/22 of 155 | 5/21 of 154 | 6/25 of 156 |
| middle | Gemini 3.8 Flash | 15/38 of 154 | 12/44 of 156 | 17/43 of 154 | 15/35 of 154 |
| middle | Gemma 4 26B and 31B | 31/68 of 309 | 38/90 of 309 | 33/78 of 310 | 37/91 of 310 |
| middle | Mistral 5 Flash | 3/46 of 154 | 5/46 of 156 | 11/44 of 151 | 13/40 of 154 |
| middle | Qwen 3.8 27B | 18/36 of 154 | 19/42 of 156 | 26/44 of 156 | 19/47 of 154 |
| small | Ministral 3 8B and 14B | 51/93 of 312 | 45/101 of 312 | 72/131 of 312 | 55/92 of 310 |
| small | Qwen 3.5 9B | 21/43 of 155 | 28/41 of 156 | 27/59 of 156 | 28/44 of 155 |
| small | Gemma 4 E4B (gpu) on the device | 9/44 of 156 | 10/62 of 156 | 7/64 of 151 | 8/61 of 155 |

Gemma 4 E4B (`-web` build) on the device had 3/18 of 72 (en), 4/23 of 72 (de), 1/21 of 48 (tr), and 2/12 of 35 (es). Gemma 4 12B on the device had 54 lines per language, too few for the app: 3/18, 1/16, 2/20 and 3/16.

### What is not measured

- **The five uses beside the talk on the device.** Gemma 4 E4B and 12B have no result for the way of asking of today, so the app says `untested`. The runs of the day before, below, asked in another way.
- **Models of the capable class other than Claude Sonnet 5.6.** Each family starts at `untested`.
- **A fluent person.** Nobody has read these outputs, so no line says `read`.

### How to measure again

The key is read from `OPENROUTER_API_KEY`, and each script stops at `--budget`. All answers and verdicts stay in the folder, so a second run pays only for what is new.

```bash
node --import tsx scripts/tutor-bench/run.ts --out <folder> --set other --way A   # beside a sentence
node --import tsx scripts/tutor-bench/judge-page.ts --out <folder>
node --import tsx scripts/tutor-bench/after-talk.ts --out <folder>                # after a talk
node --import tsx scripts/tutor-bench/after-talk-judge.ts --out <folder>
node --import tsx scripts/tutor-bench/device.ts --out <folder> --packs <folder> --model <file> --set other --way A
node --import tsx scripts/tutor-bench/results.ts --after <folder> --page <folder> # writes results.json
```

A changed prompt, row or guard has another hash, and its old results no longer count. `scripts/ai-gates/ask-hashes.ts` says which.

## Grounded questions with teacher's notes, 2026-12-27

To lower errors from small on-device models on grammar and word questions, we added 4,092 audited teacher's notes (all 48 course units plus all 1,011 lexicon concepts across English, German, Turkish and Spanish; 48,787 claims checked by independent reviewers, 3,175 inaccurate or misleading claims removed before export into `content/teacher-notes/`).

On 120 hard trick questions (30 per language: words, sentences, rules and exercise misses), Gemma 4 E4B (`-gpu`) on a Radeon 780M (WebGPU, median 3.22 s/answer), two blind judges (mean of both judges):

| Run | All (120) | en (30) | de (30) | tr (30) | es (30) |
|---|---|---|---|---|---|
| E4B without notes (`-web` baseline, wrong / misleading / fine) | 21.7 / 34.2 / 44.2% | - | - | - | - |
| E4B (`-gpu`) with teacher's notes (wrong / misleading / fine) | 15.0 / 29.2 / 55.8% | 11.7 / 23.3 / 65.0% | 20.0 / 26.7 / 53.3% | 23.3 / 33.3 / 43.3% | 5.0 / 33.3 / 61.7% |

Both judges agreed on 16/120 wrong answers (13.3%).

## Device model windows and memory, 2026-12-27

Measured in Chrome with WebGPU on Radeon 780M using `windows.mts` and `layer.mts` (testing retrieval of facts at start and middle of full-window prompts, plus abort, queue, multi-tab lock, unload and removal):

| Pack | Measured max window | Peak graphics memory | Status |
|---|---|---|---|
| `lm-gemma-4-e4b-gpu` | 32,768 tokens (29,421 input tokens, 14 to 25 tps) | 3.82 GB | `current` (replaced `-web`) |
| `lm-gemma-4-e4b-web` | 24,576 tokens (22,145 input tokens; broke at 32,768) | 3.30 GB | `retired` (next: `-gpu`) |
| `lm-gemma-4-12b-gpu` | 32,768 tokens (29,425 input tokens, 10 to 11 tps) | 8.47 GB | `current` |

Unloading a WebGPU model returned graphics memory to 0.02 GB above baseline.

## The model on the device, 2026-12-26

Gemma 4 E4B, tier c on the graphics chip (WebGPU, 2.97 GB), tier d on the processor (4.22 GB). Nothing that a person types leaves the device. "Passed" and "failed" are the words of that time, when a use that failed was left out. The limits were those above and one more: at most 10 in 100 not shown at all.

| Use | Tier c | Tier d |
|---|---|---|
| Sentence parts, German to English | 0 of 70 wrong, passed | 1 of 71, passed |
| Sentence parts, English to German | 0 of 68, passed | 2 of 67, failed |
| Sentence parts, Spanish to English | 1 of 68, passed | 2 of 70, failed |
| Sentence parts, Spanish to German | 1 of 67, passed | 0 of 69, passed |
| Sentence parts with Turkish | failed | not tried |
| New example sentences | failed (3 to 4 of 72 wrong, 12 to 15% odd) | not tried |
| Second translation | failed | not tried |
| Free talk | failed twice, see below | failed twice |

## The talk, the first two rounds

E4B on both tiers (c is WebGPU, d is the processor), two Opus judges, blind. No fluent person has read the lines. 

- **Round 1**, first design (lf/ai at dd8f601): cards with 5 to 7 facts, suggested lines, guards. The learner lines came from the author of the cards.
- **Round 2**, second design (df6c77a, learner lines 7e77d14): cards with 33 to 37 facts, code decides what kind of line the learner said, says the sums and the author's replies, and asks the questions of the scene. The learner lines came from an author who saw only the roles and the opening lines.

The learner lines differ, so the two rounds do not show which design is better. Both fail.

Each cell is wrong/odd, first judge, then second judge.

| | lines per tier | round 1, c | round 1, d | round 2, c | round 2, d |
|---|---|---|---|---|---|
| de | 108 | 4/21, 5/17 | 3/20, 3/21 | 4/32, 4/34 | 3/34, 3/37 |
| en | 108 | 1/19, 4/18 | 1/19, 1/19 | 4/23, 2/22 | 5/29, 3/28 |
| es | 108, then 107 | 4/17, 5/16 | 4/21, 4/21 | 7/35, 8/35 | 5/32, 7/35 |
| tr | 107, then 108 | 5/31, 5/29 | 8/26, 8/25 | 2/40, 4/39 | 3/32, 6/37 |

Round 2, both tiers together: de 7/66 and 7/71, en 9/52 and 5/50 of 216, es 12/67 and 15/70 of 214, tr 5/72 and 10/76 of 216. The two judges gave the same verdict to 804 of 862 lines.

### What the judges named in round 2

"Not fine" means odd or wrong for both judges.

| who wrote the line | lines | not fine |
|---|---|---|
| the model | 688 | 190 (28%) |
| "I do not know that", 87 of 90 times said by the model itself | 90 | 44 (49%) |
| the author's reply, put in by code | 54 | 20 (37%) |
| the goodbye of the card, put in by code | 28 | 18 (64%) |
| a sum or a price, put in by code | 2 | 0 (one judge: odd) |

- Stock replies in the wrong place: "¡Qué bien!" to a child who needs the toilet, "That sounds fun!" to "Maybe".
- "I do not know that" about the role's own goods, where the card gives the answer: a waiter with cake who does not know if there is something to eat. Also to a proposal or to "Do you know a ...?", where it is the wrong sentence.
- A fact of the card that does not answer: a quiet beach is asked for, and the reply is about quiet rooms.
- The partner sells what he does not have: strawberries, eggs, oranges.
- The fixed lines of the card. One goodbye cannot fit every end: "The course is starting, see you later" to somebody who leaves until Monday, "See you on Saturday" without a date.

Prices and settled things were hardly named. The sum is not proved by this round: it came up once per tier, for one thing, and never for several.

### What would have to be different for a third try

The faults are choices of words, not missing facts: 33 to 37 facts in place of 5 to 7 did not bring the odd lines under 10%, and most of what is odd is a true or harmless sentence in the wrong place. No guard can see that. So the model has to be another one: a bigger one on the device, or E4B tuned on talks of this kind that fluent people wrote or corrected in all four languages. Neither has been tried. A bigger one costs memory and time, and on the processor E4B already needs about 2 seconds for a turn and 17 for its first one on a new card. A tuned one needs such talks, a check of the licence and a model file of our own to host. Test that model alone first, on about 100 new learner lines with two blind judges, before anybody writes code around it. And the model is not all of it: the card needs several goodbyes and replies that fit the moment, and "we have none" in place of "I do not know" for the role's own goods. The limits stay as they are.
