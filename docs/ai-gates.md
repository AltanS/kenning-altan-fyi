# What the model on the device may do

Kenning can load a language model (Gemma 4 E4B) into the browser. It is not a server model: nothing that a person types leaves the device. A small model makes mistakes that a learner cannot see, so every use of it stands behind a gate, per language pair and per tier. Tier c runs on the graphics chip (WebGPU, 2.97 GB), tier d on the processor (4.22 GB).

A gate opens in production only when both steps are done:

1. Two judges who do not know the origin read at least 60 outputs. At most 3 in 100 may be wrong (below 100 outputs: at most one), at most 10 in 100 odd, at most 10 in 100 not shown at all. A verdict of one judge is enough to count.
2. A named person who speaks the language reads the page of outputs and signs in `app/lib/ai/gates.json` (`readBy`). A person can close a pair that the judges passed. A person cannot open one that they failed.

The judges are language models. They agree with each other, and that is consistency, not truth. This is why step 2 exists.

## State on 2026-12-26

No gate is open, so production offers no model and no download. A build with `AI_GATES=preview` shows the pairs that passed step 1. Never set it in production.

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

What failed is not in the build (`app/lib/ai/in-build.ts`, a test ties it to `gates.json`).

## The talk, two rounds: closed and out of the build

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

The faults are choices of words, not missing facts: 33 to 37 facts in place of 5 to 7 did not bring the odd lines under 10%, and most of what is odd is a true or harmless sentence in the wrong place. No guard can see that. So the model has to be another one: a bigger one on the device, or E4B tuned on talks of this kind that fluent people wrote or corrected in all four languages. Neither has been tried. A bigger one costs memory and time, and on the processor E4B already needs about 2 seconds for a turn and 17 for its first one on a new card. A tuned one needs such talks, a check of the licence and a model file of our own to host. Test that model alone first, on about 100 new learner lines with two blind judges, before anybody writes code around it. And the model is not all of it: the card needs several goodbyes and replies that fit the moment, and "we have none" in place of "I do not know" for the role's own goods. The limits and the named fluent reader stay as they are.
