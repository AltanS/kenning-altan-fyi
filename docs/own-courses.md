# Own courses: a learner makes a course, and can share it

"The gossip tense" in, a short course out. A capable model writes it, a cheap one checks it, code proves what code can prove.
The app stays local-first: our server never calls a model and never sees the wish.

## Decisions

1. **Any model of the learner.** The app knows connections: a provider in the cloud, a server on the learner's own computer or in their home network, the model file on the device, and the model of the browser. Any of them can write a course and any can check one. We pay nothing and see nothing. OpenRouter is one provider among others. It is suggested first because it has a sign-in that needs no key to copy.
2. **Two roles in Settings.** *Advanced* plans, writes and rules on doubts. *Fast* solves every exercise without the key and reads every other sentence for wrong forms. Each is a connection and a model, and the two can be at different places. When only one role is set, that model does both, and the screen says that the second reader is the writer. The two should come from different companies, and the screen says so when they do not. Suggested at OpenRouter: advanced `anthropic/claude-sonnet-5.6`, fast `google/gemini-3.8-flash`.
3. **The maker holds no key and has no network.** It runs in a worker of its own, whose file gets `default-src 'none'; script-src 'self'`. With `open` the page hands it one MessagePort, and each question goes through that port to the router of the page, and from there to the gate of the connection. A gate holds one key and reaches one address (`gate-rpc.ts`). The maker reads texts that a model wrote, so this way a text cannot make it send anything.
4. **Keys** are the matter of the gates: `app/lib/store/key-store.ts`. "Stay connected on this device" is on at first, with one honest sentence, for every provider. A key never syncs, is never in an export or a log, and goes on Disconnect, Erase and sign-out. A sign-out also stops every gate, so a key that is only in memory goes too.
5. **The page knows the money, the maker counts it.** The maker asks for the facts of a model over the same port: provider, place, class, window, price. A model at home is free. A model whose price nobody knows counts with a dear one, so that the limit still holds.
6. **No finished step is paid twice.** The plan is shown first and costs 3 to 4 cents with the suggested models. The learner sees an estimate, may change the wish, then says go. Every finished step is saved on the device at once, so a closed tab goes on where it was. A limit per course (2 dollars) stops the run. A question that got no answer may have run and been paid: it counts with its highest price, the run stops, and it is asked again only when the learner says "Go on".
7. **One course is one row.** It is stored as a `documents` row of kind `own-course`, at most 60 KB. Sync, export, import and delete come from the store that exists.
8. **The same lesson screens.** An adapter reads a part as a `Unit`. So the rule card, the exercises, the checker and the review calendar are those of our own courses. New: a line for the situation above an exercise, and the dialogue.
9. **Without an account at a provider.** "Copy the prompt" gives the open prompt for any chat, "Paste the answer" takes the JSON back. A file works too. All go through the same code checks. The prompt asks for 1 or 2 parts, because a chat that writes 4 at once writes them badly. No second reader sees a pasted course, and it says so.
10. **It says what it is.** Every own course shows which model wrote it, what was checked, and that no person has checked the language. A file or a pasted course can claim any model, so "the file says" stands before the name.
11. **The worker checks its own commands.** A wish has at most 300 characters and a limit is at most 5 dollars, whatever a screen sends. One run at a time over all tabs, by the Web Lock `own-course-run`.
12. **The models refuse two kinds of wish:** one that is not about the language, and one where the course would help to hurt, cheat or harass somebody. The plan offers the nearest course that is fine.
13. **The hash of the prompts is pinned.** A test fails when a prompt, a description in a schema, or the form for a class of writer changes and `PROMPT_VERSION` does not. The version is stored in every course.
14. **A course names who wrote it and where.** `madeBy.advanced` and `madeBy.fast` hold the provider and the model (`writers.ts`). An address that somebody typed is only ever `custom`: a host can name a person. A run that went on with another model names both.

## The format

`schema` is 1. Nothing of the format was released before these rules, so there is one form to read (`format.ts`).

- An exercise has the accepted `answers` (up to 16), the named `wrong` ones, and at most 2 `other`: right language with another shade, or not the form that the part practises. An `other` is never a mistake and never the answer. The learner reads its one sentence and tries again. A "choose" has none: the situation must make the other form wrong.
- `before` is what another person just said. `situation` and `meaning` are in the language of the explanations.
- `hint` is the base word and nothing else, at most 40 characters. `why` is shown only after a miss that has no name.
- An exercise id is 6 random letters and digits, made once and never used again. Ids of parts, mistakes and exercises are unique in a course.
- Written-out patterns: at most 64 for the answers of an exercise, 32 for its wrong answers and 700 for a course. The schema counts them before any check runs.
- Text of the course language is NFC and in Latin letters. Addresses, handles, long numbers and broken characters are refused.
- A course over 60 KB loses word lists first, then the last exercises, the dialogue last. What is dropped is counted.

## On the device

| What | Where |
|---|---|
| The row: its id, what it says beside the course, and the one check | `app/lib/own-course/course-row.ts` |
| The port for the screens: list, get, save, replace, remove, parts | `app/lib/own-course/shelf.ts` |
| One course as a file | `app/lib/own-course/course-file.ts` |
| Which of two versions wins | `app/lib/store/course-versions.ts` |
| What becomes a copy, and what the copy is | `app/lib/store/kept-course.ts`, `app/lib/own-course/copy.ts` |
| The run of the maker | `app/lib/store/maker-store.ts`, `maker-keys.ts` |

- The row id is `own-course:<course id>`, so a course that is added twice is one row. Beside the course the row says where it came from (`origin`): `made`, `pasted`, `file`, or `community` with the version that was added.
- The check runs at every door: a save, a push on the server, a pull, an import file, and a row that an older build has set aside. A save throws `course-invalid` or `course-too-large`. A pull sets the row aside with its text, an import counts it, and the server names it in `rejected`.
- **The higher `version` wins, not the clock.** Of the same version the later stamp wins. Deleting follows the stamp, like every other row, so a course that was deleted can be added again in an older version. The devices decide this. The server keeps the row with the greater stamp, as it does for all rows. When an old version has replaced a newer one there, the next sync of a device that holds the newer one puts it back.
- **The version that loses is kept as a copy.** Two devices can both write version 3 without knowing of each other. One keeps the place and the answers. The other one becomes a course of its own, with a new id, version 1, and a `from` that names the old id and version. The new id is made out of the old one and the content, and the stamp is the one of the row that lost. So every device makes the same copy, once, and a copy that was deleted stays deleted.
  - No copy is made when nothing is lost: both say the same (the number, `from`, `madeBy` and `checked` do not count), the winner was made from the loser, or the loser is an older version that stands in the community as it is.
  - "Made from" is the field `before` of the row: the names of the contents that this version was made from, the newest first, at most 40. `shelf.replace` writes it. Past the 40, or without the field, a copy is made. One too many can be deleted, a lost course cannot be brought back.
  - It works at every door: two devices that sync, two tabs, an export file, one course as a file, the community, and what is left over from another account. A pasted course always has a new id. When a file or the community has the same number, the course that is here keeps the place, and the one that comes in is the copy.
  - The learner is told: a file and the community say it at once, the list in Practice says "Copy", and the page of the copy leads to the other one and says that the answers until now count there. The copy starts with an empty calendar.
  - What counts as the same is one hash, `contentHash` in `copy.ts`. The server stores it with every shared course, and the public list carries it. So the list and the page of a course both know when the same version here has other content, and a copy that is here.
  - `from` does not count for the 60 KB, so the copy of the largest course still fits. Sharing counts it.
- **A course of a newer app** (a higher `schema` with a valid id and version) is kept, synced, exported and imported as it is, and nothing of it is judged but its id. It wins over every version in an older form, whatever the numbers and the stamps say, and nothing older is written over it. The screens say that the course needs a newer version of Kenning. This build cannot make a copy of such a course, the newer app on the devices that wrote it can. So a new form has to go on writing `before`, and a new kind of `origin` needs a higher `schema`.
- A learner who changes a course of somebody else has to get a new course id. With the same id, their version 2 and the version 2 of the author are the same number.

### What happens to the answers

- They are in the review log under `own:<course id>:<part id>`. A new version keeps the calendar of every part that it still has. So the id of a part and of an exercise must stay when a course is edited, and an id that was used must not come back for something else.
- An exercise that the learner has hidden stays hidden in a new version.
- The plan asks nothing of a part that is gone. The log keeps the answers, and the calendar is there again when the course comes back.
- An own part is asked only after the learner has opened it once. It never enters a day by itself, and it opens no unit of our courses.

## The community

1. **Sharing is a separate act** with an account, and it shows exactly what will be sent. The wish is never sent. A public name is optional.
2. **The owner looks at a waiting course for one thing: abuse. The owner does not check that the language in it is right. The page of every shared course says so, next to who wrote it and what was checked.** Who checks a content before it is public can make it their own (BGH, 12.11.2009, I ZR 166/07). So there is no "I speak this language well" tick in the first version; the column stays and is null. Nobody sees a course before the owner has let it through. States: `waiting`, `public`, `refused`, `withdrawn`, `taken-down`. "Refused" and "taken down" say the reason, and how to object: by mail to the address in the imprint.
   Before sending, the author says yes to one more sentence: "I made this with the app or wrote it myself. No part is copied from a book or a site." A course with rough words is marked "Has rough words" in the list and on its page, and the owner can set the mark.
3. **The server trusts nothing.** It reads the course with the same schema and the same checks as the device, keeps who has read it beside the course and per version, and refuses a course over 60 KB, a second copy of one that is there, and more than 5 waiting courses per account.
4. **Reading needs no account.** The list and a course are public, cacheable and the same for everybody. Adding one copies it to the device. From then on it works offline, and nothing tells the server what the learner does with it.
5. **A new version** goes through the same door. The old one stays public until then. A learner who has it is asked, and nothing changes by itself.
6. **Anyone can report** a course or one exercise, also without an account. The owner sees reports on the same page as the waiting courses.
7. **The author can take it back** at any time. Copies on devices stay. When an account is deleted, its shared courses go too.
8. **Licence:** CC0 1.0 Universal, chosen for the first release. Whoever shares says yes to it in one sentence (`COURSE_LICENCE`): everybody may use the course for anything, nobody has to name the author, and copies that others have cannot be called back. Each version stores the id `cc0-1.0`. The owner of the server gets one mail when the first course waits or the first report comes in, and none while that queue stays filled. The author gets a mail when a course is published, refused or taken down, in the language of their app, and sees the same under My shared courses (`/practice/shared/mine`), which also lists courses the device no longer holds. A newer version sent while one waits takes its place in the queue. The owner area shows the number of waiting courses and open reports.
9. **On the shelf:** the same id and version with other content is a copy, with a new id and a `from` that names the old one. A course of a higher `schema` than the build knows is kept as it is, and the screen says that it needs a newer version of the app. An own course that comes back from the public list is an own one again (`made`, `pasted` or `file`), also when it comes in as a copy. Everything else about it is in "On the device".

## How the maker asks

| What | Where |
|---|---|
| The run: a list of answers saved by the name of the step, and the budget | `app/lib/own-course/run.ts` |
| What the maker needs of a model, and the form per class of writer | `model-facts.ts`, `maker-port.ts` |
| Both ends of the port | `worker/port-models.ts` |
| The model layer of the page, given once at the start of the app | `page-models.ts` |
| What the screens say about the two models | `course-models.ts` |
| Why a run stands still, and what the learner can do | `problem.ts`, `halt.ts` |

- **The schema always stands in the words too.** Many providers hold a model to the schema and never show it to the model. It then fills fields whose names it has not read about: asked for a plan (2026-12-27), GLM 5.3, GLM 5.3 Flash and Qwen 3.8 27B said "refuse" or "ask" and wrote the whole plan under it in 4 of 11 tries, and in none of 11 with the schema in the words. It costs under a cent for a course.
- **"Stop"** ends a call that costs nothing at once. A call that costs money goes on to its end, because it is paid either way, and its answer is saved.
- **Each stop has one notice** with one thing to do (`HALTS`). A new problem of the model layer does not compile until it has one.
- **A short lesson** (`size: 'lesson'`) is one part. The tutor asks for it with a wish that code has written. The learner sees that wish in the form and can change it. No model starts a run.

### A course that a small model writes

The class of a model comes from the ask table, or from the learner. A small writer is asked for less: 11 exercises in a part and not 14 (`EXERCISES_ASKED`), one part at a time (`WRITER_FORM`), less room for the answer. The schema of a part, the checks by code and the second reader are the same. So a part that does not pass is left out, as with every writer.

- Before "go" the screen says that a small model often fails at a course, and how long it takes. The minutes come from the speed that the test of the model has measured. Without a measured speed the screen names no time.
- It costs no money, so the limit never stops it. The form of a run bounds it: 4 parts, 2 writings, 2 rounds, 2 tries.
- The engine of the device waits while the tab is hidden, so the screen asks to keep the page in sight.
- **The window.** A part needs about 20,000 tokens of room with a small writer and more with others (`windowTokens` in `estimate.ts`). Ollama and others cut a longer text without a word, and we cannot read their window, so the screen tells the learner the number. Where the window is known and too small, it says that this model cannot write a course.

## The steps of one course

| Step | Tier | Input | Output | Then |
|---|---|---|---|---|
| Plan | advanced | wish, language, level | `planDraft` | the learner says go, or changes the wish |
| Write | advanced, one call per part, at the same time (a small writer: one after the other) | plan, number of the part | `partDraft` | code repairs lone bars and braces, and checks each exercise (`check.ts`) |
| Solve | fast | exercises without the key | `solverDraft` | code compares with the key |
| Wrong answers | fast, little thought, first round only | exercises and the named wrong answers, without their labels | `wrongCheckDraft` | every answer that "people do say" is a doubt |
| Read | fast, one call per part, at the same time as the first solving | every text in the course language that no solving reads, one per line with a number | `readingDraft` | every marked line is a doubt |
| Forms | code, each round, for nothing | the same lines, and what was written anew | `forms/` | every form that is probably wrong is a doubt |
| Rule | advanced, only when there are doubts | exercise or text of the card, what was found | `rulingDraft` | at most 2 rounds |

What makes a doubt or a fault:

- **Fault** (the exercise cannot stay as it is): the schema, the checker does not read its own key, a mark of a pattern is left in an answer, bars or braces in the text of an exercise.
- **Doubt from code:** the same full sentence twice, or one that is an example of the rule; a hint of more than one word, or one that gives the answer; an order exercise with 3 pieces; a capital that shows which piece comes first.
- **Doubt from the solver:** its first answer is not accepted, any answer of it hits a named wrong answer, or, in a "gap" or "choose", any answer of it would be a plain miss.
- **Doubt from the third reader:** a named wrong answer that people do say.
- **Doubt about a form:** from the reading, or from code. It can be about an exercise, or about a text of the card, the word list or the dialogue.

**What the reading reads** (`reading.ts`): the examples, the forms in braces, the mix-up pair, the table, the word list, the "before" lines, the dialogue, and every accepted and every "other" answer in its sentence. The same text in several places is one line. The wrong answers are left out, because they are meant to be wrong.

**What code knows about forms** (`app/lib/own-course/forms/`), from rules and from our word list on the device:

- Turkish: the vowels of the endings, d or t, the letter between two vowels, k and ğ, the vowel before -yor, the question particle and its place ("evde miymiş", "gelebilir misin"), "de" and "da".
- German and Spanish: an article that does not fit the gender of a noun in the word list.
- All: a capital in the middle of a sentence on a word that is no name.

Loan words ("saatler", "alkoller") and names break these rules. So a finding of code is only "probably wrong". It goes to the ruling and never takes anything out: when nobody rules on it, the text stays and the course names the part. On our own 20,000 sentences, which people wrote, code finds fault with about 1 in 2000 (`forms.test.ts`). What it found is saved like an answer, because the word list can come to the device in the middle of a run.

**What code puts right without asking** (`cleanItem` in `assemble.ts`), because there is only one way: a space before a mark, a second mark behind a gap, braces around a sentence of the card.

**The standard.** People say more than a grammar has, and a learner takes every accepted answer for correct. So the ruling accepts an answer only when a grammar of the standard language has the form. The third reader says of each answer whether that is so. A form that people only say is not accepted, and no text says that people say it.

The writer rules: keep, replace or drop. After round 2, what code faults is dropped. A "gap" or "choose" that a reader contested twice is dropped too. "keep" is the writer against the second reader alone, so these are counted in `checked.keptAgainst`.

A part with fewer than 8 exercises is written once more, then the course says that the part failed and offers to try it again.

### When an answer is cut

Thinking counts against the same room as the answer, and some models think for longer than they write. So each question has a second try, and it is put in another way (`askWayOf` in `maker-port.ts`): less thinking where `caps.effort` knows a weaker value, and twice the room, but never more than `caps.maxOutputTokens`. A third try, after "Go on", thinks still less. A list can name a value that the model does not take: then nothing was paid, and the question goes out again at once with the usual thinking. The run remembers it per model and kind of question (`cuts`), so the next part does not pay for the same cut. An answer that is whole and is followed by blanks up to the limit is taken.

**A finished text is never lost because a check of it did not finish.** A check that is cut or unreadable twice, refused or too long is given up (`openChecks`). It is not asked again, also not after a closed tab, because each try is paid.

| What did not finish | What becomes of the part |
|---|---|
| Solve, first round | It stays as code accepts it, and the course names it: "The second look at part 2 did not finish." |
| Rule, or Solve after a ruling | The exercises in doubt go, as after a finished check, while 8 are left. When all of them can go, everything that stays was checked and nothing is said. Else the others stay, and the course names the part |
| Wrong answers | It stays, and the course does not claim this check |
| Read, or no ruling on a text of the card | It stays, the course names the part, and without the reading it does not claim this check |

The named parts are in `checked.unfinished`, and writing such a part again takes its mark away. `checked.checks` holds "solved" when at least one part was solved, because the number beside it tells how many exercises, and "wrong-answers" and "read" only when that was done in every part. A plan or a part that is cut twice stops the run, and "Go on" asks in a further way.

## What the checks prove, and what they do not

**Code proves:** the course has the form of the schema, the checker accepts every key and refuses every named wrong answer, no id is used twice, the size fits.

**The second reader shows:** a fast model that did not see the key answered `solvedBlind` of the exercises with an accepted answer. The practice screens say "solved once" only when that is every exercise. It is one model, once, and not two models of different families.

**The reading shows:** the same fast model has read every other sentence once and marked what it held to be wrong. It is as good as that model is in that language.

**Planted errors: the second reader found 55 of 55.** Read this next to the other number: **of 53 right answers beyond the first in the gaps, it named 16 (30 percent).** The planted fault swaps the right answer and a wrong one, and most wrong answers are no words, so any reader finds that. The fault that real courses have is a second right answer that the key lacks. The solver has about one chance in three to show it.

**No check proves:**

- that a fluent person would say every sentence,
- that the rule card is true, or agrees with the answers. The reading looks at the forms on the card and not at what the explanations say,
- that a hint or a meaning does not give the answer away in a way that code cannot see,
- that a part teaches enough,
- anything about an exercise that the writer replaced, as far as the third reader and the reading go: they see the first round only. After that only the solving and the code look at it. So a wrong form can hide in a new `other`, where it is taught as language,
- not yet checked at all: a part with fewer than 14 exercises, or types out of order.

## Measured (2026-12-26)

Prompt version 3, writer Sonnet 5.6, both readers Gemini 3.8 Flash:

| Wish | Level | Cost | Time | Exercises | Solved blind | Kept against the reader |
|---|---|---|---|---|---|---|
| the gossip tense (Turkish) | A2 | $0.54 | 2 min | 42 in 3 parts | 41 | 1 |
| doch, mal, ja, halt (German) | B1 | $0.84 | 3 min | 54 in 4 parts, 2 dropped | 46 | 8 |
| por and para (Spanish) | A2 | $0.50 | 2 min | 42 in 3 parts | 42 | 0 |

Versions 4 and 5 say the same words to a writer that is not small. Version 5 adds the schema to them.

### One lesson by eleven other models (2026-12-27)

One lesson each through OpenRouter, prompt version 5, both readers the fast model. The schema was held by the provider ("strict") in every step, except by Haiku for the part and the ruling ("json"). "Guess" is what the screen says before the start, plan and lesson together.

| Writer and reader | Wish | Done | Time | Cost | Guess | Exercises | Solved blind |
|---|---|---|---|---|---|---|---|
| Kimi K3.2 Flash, alone | present perfect (English) | yes | 42 s | $0.014 | $0.035 | 14 | 14 |
| Gemma 4 31B, alone | halt, eben, doch, mal (German) | yes | 2 min | $0.008 | $0.004 | 14 | 13, 1 kept against the reader |
| Qwen 3.8 27B, alone | por and para (Spanish) | yes, one ruling cut | 2 min | $0.097 | $0.035 | 13 | 13 |
| DeepSeek V4 Pro, V4.1 Flash | por and para (Spanish) | yes, one check cut | 3 min | $0.080 | $0.048 | 14 | 14 |
| Claude Haiku 5.5, alone | present perfect (English) | yes, the part cut once | 4 min | $0.030 | $0.014 | 15 | 15 |
| GLM 5.3, GLM 5.3 Flash | can and cannot (Turkish) | yes | 4 min | $0.051 | $0.049 | 12 | 10, 2 kept against the reader |
| Mistral Large 4, Mistral 5 Flash | can and cannot (Turkish) | yes, the part cut once | 10 min | $0.153 | $0.056 | 12 | 12 |
| Qwen 3.8 Max, Mistral 5 Flash | halt, eben, doch, mal (German) | yes, one ruling cut, and the first part did not pass | 22 min | $0.665 | $0.158 | 11 | 11 |

Qwen Max ran twice. In the first run its ruling was cut at 8000 and at 16,000 tokens, and the lesson came out with 8 exercises and the note that the second look did not finish. After these runs the room for a part went from 24,000 to 32,000 tokens and for a ruling from 8000 to 16,000: Mistral Large and Qwen Max need 24,000 to 32,000 for a part, and Qwen Max 12,500 for a ruling.

How long a model thinks is its own. The same lesson took 3000 tokens of Kimi and 40,000 of Haiku. So the screen says the middle, and that a model that thinks for a long time can cost five times as much, but never more than the limit.

What a reading of all eight lessons finds:

- The first answer of every exercise is right.
- Mistral Large in Turkish has two faults that no check saw: "gelemeyorum" stands among the right answers, where "gelemiyorum" is meant, and its talk says "yüzabilir" against its own rule. No reader looks at the right answers after the first, or at a talk.
- What a writer adds after a doubt is the weak place. Qwen 27B teaches that "some speakers use por for deadlines", and GLM says the same of "tutabilirsin mi?". Both are wrong.
- Gemma calls "Schau doch hier" a mistake, and people say it.
- The lessons of Kimi, DeepSeek and Haiku are sound. So is that of Qwen Max, for eight times the price of DeepSeek.

The check of the wrong answers costs under 1 cent for a course with little thought (0.5, 0.8 and 0.4 cents), and 2 to 8 cents with medium thought, which the gossip and the por and para run still used. With little thought it found more that people do say (14 against 4).

What a reading of the three courses still finds:

- A gap with no base word, where more than one verb fits ("cortar" or "partir", "schau mal" or "guck mal", "mach" or "schalt"). A right answer can be called wrong.
- A "choose" about register where the right option is any adverb at all ("sofort", "immer") and the other two hold the word of the lesson. It is solved without knowing anything.
- German particles: between `ja`, `doch` and `halt` the "wrong" choice is often a sentence that people say in another mood ("Du kannst ja Italienisch!"). The situation carries the whole difference, and not every situation can.

### Reading check on Turkish courses (2026-12-27)

Two blind judges (Claude Opus 5.6 and GPT-6.2 Sol) read every sentence in the course language (`scripts/own-course/judge.ts`), before the reading check and after the final prompt and form-check changes. "Same" is the same wish used during tuning; "new" is a fresh run. Values are wrong lines per 100 judged lines where both judges agreed (with individual judges in parentheses when they differ).

| Writer and reader | Wish | Before reading check | Final, same | Final, new |
|---|---|---|---|---|
| Claude Sonnet 5.6, Gemini 3.8 Flash | gossip tense (3 parts) | 0.4 | 0.0 (0 of 255) | 0.0 (0 of 218) |
| Gemma 4 31B, alone | can and cannot (1 part) | 27.3 | 1.7 (1 of 59) | 0.0 (0 of 60; Opus 0.0, GPT 1.7) |
| Mistral Large 4, Mistral 5 Flash | can and cannot (1 part) | 2.0 | 0.0 (0 of 108; Opus 0.9, GPT 1.9) | 30.5 (18 of 59) |

On the new Mistral run, Mistral Large 4 put bar markers between words (`Ben|Türkçe|konuş|abil|iyorum.`) instead of around one ending inside a word. The fast reader (`read:1.1`, Mistral 5 Flash) flagged all 18 lines, and during ruling Mistral Large 4 kept them ("The text with bars is correct"). On the runs where the writer respected the notation, the reading check and form rules brought agreed errors to 0 to 1.7 per 100 lines.

Earlier runs, prompts of before (56 or 55 exercises): Opus 5.6 as writer $1.06, Sonnet 5.6 $0.40 to $0.48, GPT-6.2 Sol $0.21 for 42. Planted errors: right and wrong answer swapped in 55 of 154 exercises. Gemini 3.8 Flash and Mistral 5 Flash found 55 of 55 and doubted none of the 99 good ones. Haiku 5.5 found 53 and doubted 15.
A wish that is not about the language is refused, an unclear one gets a question, and commands inside a wish change nothing.
