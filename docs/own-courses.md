# Own courses: a learner makes a course, and can share it

"The gossip tense" in, a short course out. A capable model writes it, a cheap one checks it, code proves what code can prove.
The app stays local-first: our server never calls a model and never sees the wish.

## Decisions

1. **The learner's own model account.** The device talks to OpenRouter directly, with the learner's account. We pay nothing and see nothing.
2. **Two tiers in Settings.** *Advanced* plans, writes and rules on doubts. *Fast* solves every exercise without the key. Each is a model id: a short list to pick from, or any id typed in. The two should come from different vendors, and the screen says so when they do not. Defaults: advanced `anthropic/claude-sonnet-5.6`, fast `google/gemini-3.8-flash`.
3. **Connect, no key to copy.** OpenRouter's sign-in with PKCE, with a spending limit (5 dollars) and an end (30 days) prefilled. The code comes back to `/settings/connect`. Pasting a key works too.
4. **The key lives in memory.** OpenRouter's docs say that an app must not store such a key in the browser, because every script of the page could read it. So the default is: it is gone when the tab closes. "Stay connected on this device" is a choice, off at first, with one honest sentence. The key never syncs, is never in an export or a log, and goes on Disconnect, Erase and sign-out.
5. **Only one worker may leave the house.** The page keeps `connect-src 'self'`. The course maker runs in a worker of its own, whose file has its own policy with `connect-src https://openrouter.ai`. No other script gets that.
6. **No finished step is paid twice.** A call that is on its way when the tab closes is lost, and paid. The plan is shown first and costs about 2 cents. The learner sees an estimate, may change the wish, then says go. Every finished step is saved on the device at once, so a closed tab goes on where it was. A limit per course (2 dollars) stops the run.
7. **One course is one row.** It is stored as a `documents` row of kind `own-course`, at most 60 KB. Sync, export, import and delete come from the store that exists.
8. **The same lesson screens.** An adapter reads a part as a `Unit`. So the rule card, the exercises, the checker and the review calendar are those of our own courses. New: a line for the situation above an exercise, and the dialogue.
9. **Without an account at a provider.** "Copy the prompt" gives the open prompt for any chat, "Paste the answer" takes the JSON back. A file works too. All go through the same checks.
10. **It says what it is.** Every own course shows which model wrote it, what was checked, and that no person has read it, until one has.

## The community

1. **Sharing is a separate act** with an account, and it shows exactly what will be sent. The wish is never sent. A public name is optional.
2. **Nobody sees a course before the owner of the server has said yes.** States: `waiting`, `public`, `refused` (with a reason that the author can read), `withdrawn`, `taken-down`.
3. **The server trusts nothing.** It reads the course with the same schema and the same checks as the device, sets `readBy` to null, and refuses a course over 60 KB, a second copy of one that is there, and more than 5 waiting courses per account.
4. **Reading needs no account.** The list and a course are public, cacheable and the same for everybody. Adding one copies it to the device. From then on it works offline, and nothing tells the server what the learner does with it.
5. **A new version** goes through the same door. The old one stays public until then. A learner who has it is asked, and nothing changes by itself.
6. **Anyone can report** a course or one exercise, also without an account. The owner sees reports on the same page as the waiting courses.
7. **The author can take it back** at any time. Copies on devices stay. When an account is deleted, its shared courses go too.
8. **Licence:** open, see the question to the owner.

## The steps of one course

| Step | Tier | Input | Output | Then |
|---|---|---|---|---|
| Plan | advanced | wish, language, level | `planDraft` | the learner says go, or changes the wish |
| Write | advanced, one call per part, at the same time | plan, number of the part | `partDraft` | code checks each exercise (`check.ts`) |
| Solve | fast | exercises without the key | `solverDraft` | code compares with the key |
| Rule | advanced, only when there are doubts | exercise, what was found | `rulingDraft` | at most 2 rounds, then code drops what still fails |

A part with fewer than 8 exercises is written once more, then the course says that the part failed and offers to try it again.

## Measured (2026-12-26)

| Wish | Writer | Cost | Time | Exercises |
|---|---|---|---|---|
| the gossip tense (Turkish) | Opus 5.6 | $1.06 | 122 s | 56 of 56 |
| the gossip tense (Turkish) | Sonnet 5.6 | $0.45 | 101 s | 56 of 56 |
| die Klatschform (Turkish) | GPT-6.2 Sol | $0.21 | 89 s | 42 of 42 |
| doch, mal, halt, eben (German) | Sonnet 5.6 | $0.48 | 94 s | 56 of 56 |
| how to haggle at the bazaar (Turkish) | Sonnet 5.6 | $0.40 | 71 s | 55 of 55 |

Planted errors: right and wrong answer swapped in 55 of 154 exercises. The second reader found 55 of 55 with Gemini 3.8 Flash and Mistral 5 Flash and doubted none of the 99 good ones. Haiku 5.5 found 53 and doubted 15.
A wish that is not about the language is refused, an unclear one gets a question, and commands inside a wish change nothing.
What this does not prove: that a fluent person would say every sentence.
