# What we know about the models of the tutor

A learner chooses the model: a file on the device, the model of the browser, a server at home, or a provider with their own account. We cannot test them all, and a model makes mistakes that a learner cannot see. So the app says what our tests found, in one line under the model, and takes nothing away.

**A test result is information and closes nothing.** Until December 2026 it was a gate: a use that failed was not in the build, and one that passed waited for a person who signed. Now every use is offered with every model, and the line under it is the honest part.

| Standing | What the line says |
|---|---|
| `read` | who read the answers in this language, and how many were wrong |
| `judged` | that two AI judges read them, how many were wrong, and that no person has read them |
| `weak` | "Weak here", with the numbers |
| `untested` | that we have not tested it in this language |

The limits of `judged` are those of the old gate (`TEST_LIMITS`). Two judges who do not know the origin read at least 60 outputs. At most 3 in 100 may be wrong (below 100 outputs: at most one), at most 10 in 100 odd. A verdict of one judge is enough to count. The judges are language models. They agree with each other, and that is consistency, not truth.

**The way of asking is data.** `ASK_TABLE` in `app/lib/ai/tutor/ask-table.ts` has a row for every use and every class of model: small, middle, capable. `MODEL_ROWS` puts a family of models into a class. A model that no row knows is small on the learner's own hardware and middle anywhere else, and the learner can say otherwise. A result counts only for the way of asking that was tested, so a new row starts at `untested`.

**What code holds, whatever a test says:**

1. No model writes the review calendar.
2. No model gives a verdict on an answer. The checker does.
3. No text of a model becomes a word in practice without a tap of the learner.
4. The guards that stop real harm stay for every class: an empty text, markup, thoughts, the wrong language, a text that is too long.

**Course mode has no such line.** A course has checks of its own, and its page says which ones were made and which model wrote it (`docs/own-courses.md`). A small model gets a warning before it writes one.

## The model on the device, 2026-12-26

Gemma 4 E4B, tier c on the graphics chip (WebGPU, 2.97 GB), tier d on the processor (4.22 GB). Nothing that a person types leaves the device. "Passed" and "failed" are the words of the old gate. It had the limits above and one more: at most 10 in 100 not shown at all.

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
