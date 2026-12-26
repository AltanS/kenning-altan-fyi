# CONTENT-SPEC: what the authors write and what the machine proves

**Run all checks on one unit** (once per machine first: `scripts/content/zemberek/fetch.sh`):

```bash
nix shell nixpkgs#jdk21_headless nixpkgs#languagetool -c pnpm cli content check content/course/tr/tr.a1.05.json
```

A folder works too. Add `--write` to record the passed checks in the file, `--release` to fail on any check that did not run.
The blind solve costs money, so it runs only with `--blind` and `BLIND_BASE_URL`, `BLIND_MODELS="family-a/model,family-b/model"`, `BLIND_API_KEY`.
"NOT RUN" is never a pass. Without a word list under `content/lexicon/`, vocabulary and de, en, es form items are not proved.
Function words and names the lexicon needs: `content/lexicon/function-words.json` `{ "de": ["der"] }` and `names.json` `["Ali"]`.

The bar is `sample/`: four complete units, `tr.a1.05`, `de.a1.08`, `en.a1.04`, `es.a1.09`, with 106 items, 239 accepted answers and 459 named wrong answers. `sample/tags.json` holds their tags. All pass `pnpm cli content check`.

## 1. Files

| File | Holds | Written by |
|---|---|---|
| `content/course/<lang>/tags.json` | All error tags of a language | One author per language, first, from CURRICULUM.md |
| `content/course/<lang>/<unit>.json` | One unit | Course author |
| `content/lexicon/concepts/<topic>.json` | The word list, by topic | One author for the concepts, then one per language |
| `content/sentences/<lang>.jsonl` | The sentence bank | Script |
| `content/scenes/<lang>/<scene>.json` | Guided dialogues | Course author |

Ids are never reused. An item whose key changes its meaning gets a new id, because old answers point to the old one. Fixing a gloss or adding an accepted answer keeps the id.

## 2. Unit and item schema

The TypeScript source is `app/lib/tutor/types.ts`. The zod schema in `content/schema.ts` has the same shape.

| Field | Rule |
|---|---|
| `gloss` | The meaning in all three other languages. Always shown before the answer. |
| `accepted` | Every correct answer, as patterns. The first pattern gives the model answer. |
| `wrong` | Named wrong answers: `{ answer, tag }`. Patterns are allowed. |
| `cue` | The base word or hint after the sentence, for `gap` and `choose`. |
| `why` | One extra sentence for this item, only when the tag text does not explain it. |
| `strict` | Only when accents are the lesson and no named wrong answer can say so. |
| `requires`, `tags`, `vocab` | Earlier units, tags used in the unit, new concepts (12 or fewer). |
| `rule.table` | Optional, up to 7 rows. |
| `rule.contrast` | One note per source language, in English and German. |
| `checks` | What has passed. A script writes it, never an author. |

**Patterns.** `(x)` is optional. `[a|b]` is a choice. No nesting. At most 64 variants. `(Ben) parka gidiyorum.` gives two answers, and the capital letter moves by itself. The model answer leaves out what is optional and takes the first choice.

**Types.** `gap`: one `___`, one key per meaning. `choose`: one key, 2 or 3 wrong options, and every wrong option has a tag. `order`: chips in `tokens`, every correct order in the key. `form`: `lemma` and `slot`. `translate`: the gloss is the task.

**Slots of `form` items.** `pres.ich`, `neg.she`, `dat.sg`, `loc.sg`, `abl.sg`, `acc.sg`, `gen.sg`, `poss.1sg`, `pl`, `yor.1sg`, `past.3sg`, `part`, `inf`. The app shows a plain label from the locale files: `dat.sg` in Turkish reads "Where to?". The learner never sees a slot id.

### Mix per unit

| Type | Count | Note |
|---|---|---|
| choose | 5 or 6 | first contact, with whole sentences where order is the point |
| gap | 9 to 11 | the core |
| form | 0 to 4 | only where the pattern is a rule. None for `gustar` or gender. |
| order | 2 or 3 | 3 to 6 chips |
| translate | 5 to 7 | open type, needs the most care |

24 items or more. Each tag that CURRICULUM.md lists for the unit is a named wrong answer in at least 4 items.

## 3. Rules for sentences

1. **Natural.** Somebody would say it. No "The pen is on the uncle".
2. **Short.** 10 words or fewer.
3. **One lesson per item.** Everything else in the sentence is from earlier units.
4. **No trick.** If two answers are right, both are keys, or the sentence changes. An item never depends on a trap in the gloss.
5. **The gloss decides.** Reading only one gloss, a strong speaker must reach the key. Turkish `o` hides he and she, so use a name. English "you" hides `du` and `ihr`, so write "you two", or accept both.
6. **Named wrong answers are real errors** that a learner makes. No random letters. A wrong answer must be wrong with this gloss, not only unusual.
7. **People** have names from all four languages. No stereotypes, no politics, no brand names, no alcohol as a goal.
8. **Address.** Explanations use `du` in German and "you" in English.

### Keys that authors forget

| Language | Always check |
|---|---|
| All | Digits and words for numbers. Two time words for the same time. Synonyms at the same level (`anfangen, beginnen`). |
| de | Both orders with a time word first. `du, ihr, Sie` when the gloss does not decide. |
| en | British and American words. `have you got`. The continuous form when the gloss allows it. |
| es | Pronoun or none. Both places of `lo`. `tú, usted, vosotros, ustedes`. The order with the person last. |
| tr | Pronoun or none. Every order with the verb last. `işe` and `işime`. `bir` or none. |

## 4. Rule cards

- `short`: one sentence, 110 characters or fewer. It is also the hint and the message for a miss without a tag.
- `body`: 60 to 140 words, in both languages. Not a word for word translation. Short paragraphs.
- Target language forms stand in braces: `{okula}`. The app shows them with `lang` and the reading font. The checker finds them there.
- Never print a wrong form on a rule card. The wrong form is what stays in memory.
- At most one grammar term per card, explained at first use.
- 4 examples, each with three glosses.
- No em dash, no exclamation mark, no "easy", "simply", "just", "don't worry".
- Tag texts: `ask` is one question that leads to the answer without giving it. `say` is one or two sentences that state the rule. Neither says that the learner failed.
- The workspace rule for user-facing prose holds. The English is written by hand. The German goes through `wordsmith`, and the author checks the diff.

## 5. Vocabulary

- Words of a sentence come from: the word list up to the band of the unit, the closed list of function words, `vocab` of this or an earlier unit, or the name list.
- Units 1 to 4 use band 1. Units 5 to 8 use bands 1 and 2. Units 9 to 12 use all three.
- The check runs on forms, not lemmas, so it needs the form tables of section 6.

## 6. Word list

1,500 concepts, three bands of 500. A concept is one meaning, not one word.

```ts
interface Concept {
  id: string;                    // 'key.lock': English word, dot, sense. The sense is left out when there is one.
  topic: TopicId; band: 1 | 2 | 3;
  pos: 'noun' | 'verb' | 'adj' | 'adv' | 'phrase' | 'function';
  hint?: Record<Lang, string>;   // needed when the word has two common meanings in any of the four languages
  notes?: Partial<Record<Lang, Record<Lang, string>>>; // what only one language does with it, for its learners: notes.tr.en
  words: Record<Lang, Word>;
  example: Record<Lang, string>; // 4 sentences that mean the same
  exampleForm: Record<Lang, string>; // the form of the word in that sentence, exactly once
}
interface Word {
  lemma: string;
  article?: string;              // as spoken: der, la, and el for el agua
  gender?: 'm' | 'f' | 'n';
  also?: string[];               // same meaning, same level: accepted
  near?: string[];               // possible answer to the prompt, but not this word: a nudge
  variants?: string[];           // spelling: color for colour
  forms: Record<string, string>; // slot to form
}
```

```json
{ "id": "key.lock", "topic": "home", "band": 1, "pos": "noun",
  "hint": { "en": "for a door", "de": "für die Tür", "es": "para la puerta", "tr": "kapı için" },
  "words": {
    "en": { "lemma": "key", "forms": { "pl": "keys" } },
    "de": { "lemma": "Schlüssel", "article": "der", "gender": "m", "forms": { "pl": "Schlüssel", "dat.pl": "Schlüsseln" } },
    "es": { "lemma": "llave", "article": "la", "gender": "f", "near": ["clave"], "forms": { "pl": "llaves" } },
    "tr": { "lemma": "anahtar", "forms": { "pl": "anahtarlar", "acc.sg": "anahtarı", "dat.sg": "anahtara", "loc.sg": "anahtarda",
      "abl.sg": "anahtardan", "gen.sg": "anahtarın", "poss.1sg": "anahtarım", "poss.2sg": "anahtarın", "poss.3sg": "anahtarı" } } },
  "example": { "en": "I can't find my key.", "de": "Ich finde meinen Schlüssel nicht.", "es": "No encuentro mi llave.", "tr": "Anahtarımı bulamıyorum." },
  "exampleForm": { "en": "key", "de": "Schlüssel", "es": "llave", "tr": "Anahtarımı" } }
```

**Forms per language**

| | Noun | Verb | Adjective |
|---|---|---|---|
| en | pl | pres.she, ing, past, part | comparative when irregular |
| de | pl, dat.pl, acc.sg only when it differs | pres.* (6), part, and `aux` haben or sein. `sep` for the split part. | none |
| es | pl | pres.* (6), indef.* (6), part, ger | f, pl, f.pl |
| tr | the 9 forms above | yor.* (6), neg.yor.3sg, past.* (6), inf | none |

**Topics** (12): first words, people and family, home, food and drink, shopping and money, town and travel, time and dates, work and school, body and health, free time, nature and weather, qualities and feelings. "First words" has 60 concepts and feeds the first sessions. The others have 100 to 160.

**Rules**

1. A concept needs a word of the same level in all four languages. If one language has no single word, drop the concept or make it a `phrase`.
2. No list is copied from a source with a share-alike licence. The authors choose the concepts. A frequency list may guide the choice only after its licence is checked.
3. `knownForms` (`design/O3/ENGINE.md`, 3.3) is built from every lemma, form, `also` and variant, and from the course. A missing form can turn a real other word into a "typing error", so the tables must be complete.
4. The example is a sentence of the learner's level, 8 words or fewer, and not taken from the course.

## 7. Sentence bank

- Source: Tatoeba. Sentence text is CC BY 2.0 FR, a part is CC0. Store sentence id, author name and licence per row, and show them in the credits. Leave out rows without an author.
- Use only pairs that a person linked directly. No pair through a third language, and no machine translation.
- Filter: 3 to 10 words, every word in the word list, a capital at the start and a final mark, no names of living people, no duplicate after normalisation.
- LanguageTool must be clean for de, en, es. Zemberek must parse every word for tr.
- Sentences are for reading and for gaps on word cards. The key of such a gap is open.
- Turkish and Spanish have few direct pairs. When there is none for the learner's language, show the pair in the explanation language and say which language it is.
- Shape: `{ id, lang, text, author, licence, concepts: string[], pairs: { lang, id, text, author, licence }[] }`.

## 8. Scenes: guided dialogue

One file serves two paths. **Scripted**: code plays the partner, and the learner solves one task per turn. It works for all four languages and on every phone, with no model. **Talk**: the gated model plays the partner. It gets `talk` and the goals, and it gives no verdict (rulings 1 to 4).

F1 section 6.3 puts scripted dialogues out of this round and ties scenes to a passed `talk` gate. I ask to change that. Ruling 7 says that a phone must be complete with no model, and ruling 4 leaves Turkish without a model. Without the scripted path, Turkish learners and phone users get no dialogue at all.

```ts
interface Scene {
  schema: 1; id: string; lang: Lang; level: 'A1' | 'A2';
  after: string;                       // the unit that must be open
  title: Both; setting: Both;          // where you are and what you want
  partner: { name: string; who: Both; address: 'du' | 'Sie' | 'tú' | 'usted' | 'sen' | 'siz' | 'you' };
  goals: { id: string; say: Both; phrases: string[]; model: string; gloss: Gloss }[];   // 3 to 5
  turns: { id: string; partner: string; gloss: Gloss; goal?: string; task: ExerciseItem }[]; // 5 to 8
  // The scene card for the model. Every language may have one, the 'talk' gate decides if it is used. See SceneTalk in app/lib/tutor/types.ts.
  talk?: { role: string; facts: string[]; lines: string[]; total?: string; unknown: string; opening: string; close: string; maxTurns: number };
}
```

```json
{ "id": "de.scene.cafe", "after": "de.a1.05", "title": { "en": "At the café", "de": "Im Café" },
  "partner": { "name": "Jonas", "who": { "en": "the waiter", "de": "der Kellner" }, "address": "Sie" },
  "goals": [ { "id": "order", "say": { "en": "Order a drink.", "de": "Bestelle ein Getränk." },
    "phrases": ["ich möchte *", "ich nehme *", "* bitte"], "model": "Ich möchte einen Kaffee, bitte.",
    "gloss": { "en": "I would like a coffee, please.", "es": "Quisiera un café, por favor.", "tr": "Bir kahve istiyorum, lütfen." } } ],
  "turns": [ { "id": "1", "partner": "Guten Tag! Was möchten Sie trinken?", "goal": "order",
    "gloss": { "en": "Hello! What would you like to drink?", "es": "¡Buenos días! ¿Qué desea beber?", "tr": "İyi günler! Ne içmek istersiniz?" },
    "task": { "id": "de.scene.cafe.1", "type": "gap", "sentence": "Ich möchte ___ Kaffee, bitte.", "cue": "ein",
      "gloss": { "en": "I would like a coffee, please.", "es": "Quisiera un café, por favor.", "tr": "Bir kahve istiyorum, lütfen." },
      "accepted": ["einen"], "wrong": [ { "answer": "ein", "tag": "de.case.acc-article" }, { "answer": "eine", "tag": "de.gender.article" } ] } } ] }
```

- The next partner line must fit after a right and after a wrong answer. The scene goes on with the right sentence.
- `phrases` only tick a goal, by code: "Done: order a drink". A goal that is not ticked is not a mistake. The learner can tick it by hand.
- `facts` are the only things the model may state about the scene (prices, opening times, names).
- A scene writes no review event in either path.
- 4 scenes per language in this round: the café, meeting someone, the way to a place, making a plan.

## 9. What the machine checks must prove

Every check runs the real engine code, not a copy. A check that cannot run fails.

| Check | Proves | Tool |
|---|---|---|
| schema | Shape, unique ids, all glosses, tag homes, counts, lengths, no long dash | `validateUnit` |
| keys | Every accepted variant gives `correct` with no slip. Every named wrong variant gives `miss` with exactly its tag. So no wrong answer hides behind the tolerance. | `validateUnit` through `checkItem` |
| order | Every key and wrong answer uses exactly the chips. For up to 6 chips, all other orders go to the blind solvers: "Which of these are also right?" | `validateUnit`, blind |
| forms | Every keyed Turkish form equals the form that Zemberek generates. German, English and Spanish forms equal the form table. | Zemberek, word list |
| languagetool | Every right sentence, with every key filled in, is clean | LanguageTool |
| vocabulary | Every form is known for the unit | word list |
| blind2 | Two models of different families solve every item without the key, once per gloss language. Every answer they give must be a key. | about 290 batched calls: 48 units, 3 glosses, 2 models |
| checker test | Planted errors are found | see below |

**What I measured on the four samples**

- *Planted errors.* The validator found 9 of 9: a wrong Turkish key, a wrong tag, a wrong answer equal to a key, a missing chip, a missing gloss, a missing gap, one option only, an unknown tag, a long dash.
- *LanguageTool is weak proof.* I gave it our own named wrong sentences. It flagged 6 of 62 in German, 30 of 64 in English, 27 of 64 in Spanish. It saw nothing wrong in most German separable verb errors. A clean result is needed, but it proves little. It found one real fault: a space after ¿ in our own key builder. That is fixed.
- *Blind solving is strong proof.* One model solved all 106 items in three gloss languages. It found 3 keys that missed a right answer (`Um wie viel Uhr`, `geht los`, `for work`) and 10 glosses or cues that were unclear. All are fixed. The fixed items were not solved a second time, and the second model family has not run yet. This is the check to spend money on. It must run per gloss language: `Nerede oturuyorsun?` can mean "Where are you sitting?", and only the Turkish gloss shows that.
- *Turkish.* The dative and locative forms were checked by a small rule in `validate.ts`, not by Zemberek.

An item that fails is fixed by its author and runs through all checks again, or it is dropped. The answer of a solver is never copied into the key without the author's reading.

## 10. Sampling plan for the human pass

F1 asks for a 10% sample. That is 29 of 288 items per language. With no defect in 29 items, up to 10% of the items can still be bad (the rule of three: 3 divided by the sample size).

1. **Read all** 12 rule cards and all tag texts per language. Every learner sees them, and they are short.
2. **Draw 60 items per language**, 5 from each unit: 2 translate, 1 order or form, 1 gap, 1 choose. The script draws with a fixed seed. The author does not choose.
3. The reader sees the item as the learner does, answers it, then sees the key and the wrong answers.
4. **Serious defect**: a wrong key, a right answer that is refused in a closed item, a sentence that nobody would say, a false explanation. **Small defect**: a better word exists.
5. **No serious defect in 60**: the true rate is below 5% with 95% confidence. The language passes.
6. **One or more**: read that unit in full, fix it, look for the same fault in all units, and draw 60 new items.
7. Turkish and Spanish need a fluent reader. Until then the course shows the label "machine-checked", as F1 says.

After release, "This is not right" on an item hides it on the device and adds it to the learner's export. No report is sent by itself.
