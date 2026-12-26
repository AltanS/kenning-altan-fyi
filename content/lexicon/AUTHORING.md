# How to write the word list

The rules are in `content/SPEC.md`, sections 5, 6 and 8, and in `content/STYLE.md`. This page says how the files work, so that a new author can go on in the same way.

No fluent reader has checked an entry yet. Do not write that somebody did.

## The files

| File | Who writes it |
| --- | --- |
| `inventory.tsv` | By hand. All 1,500 concepts: id, topic, band, part of speech, four lemmas, four hints. |
| `entries/<topic>.<band>.txt` | By hand. Everything else about a word. |
| `function-words.json`, `names.json` | By hand. Words that need no concept, and the names in the examples. |
| `concepts/<topic>.json` | The build. Never edit these. |
| `scripts/lexicon/exceptions/*.ts` | By hand. The irregular forms of each language. |

```sh
node --import tsx scripts/lexicon/build.ts             # build and check
node --import tsx scripts/lexicon/build.ts --words     # example words that the band does not know
node --import tsx scripts/lexicon/build.ts --stacked   # Turkish example forms outside the nine slots
node --import tsx --test scripts/lexicon/*.test.ts     # the tests of the forms
node --import tsx scripts/lexicon/dictionary.ts        # articles, plurals and verb forms against LanguageTool
pnpm cli content check content/lexicon                 # the official check, with Zemberek for Turkish and LanguageTool
```

The last two need the tools: `LANGUAGETOOL_BIN` is the path of `languagetool-commandline`, `ZEMBEREK_JAR` is the Zemberek jar, and Zemberek needs Java. Without `LANGUAGETOOL_BIN`, `dictionary.ts` says "tool missing" and is red.

## The state

Bands 1 and 2 are complete (1,000 entries). Band 3 has its inventory rows, and a few entries, most of them words that a course uses. When a band is complete, add it to `COMPLETE_BANDS` in `scripts/lexicon/build.ts`. From then on a missing entry is an error. Two authors can work at the same time, because each topic and band has its own file.

## The inventory

- German and Spanish nouns have their article: `der Schlüssel`, `la llave`.
- `(pl)`: only used in the plural, `las gafas(pl)`.
- `el agua(f)`: feminine, but with el.
- `el/la dentista`, `der/die Erwachsene`: one form for men and women. The list stores no gender, so the exercise does not ask for the article.
- No article where people use none: `internet`, `enero`, `Weihnachten`. These words are in `BARE_NOUNS` in `scripts/lexicon/check.ts`.
- An id never changes and is never used again.
- A concept needs a hint in all four languages when a word has two common meanings in any of them. The build finds two concepts with the same word. It cannot find a second meaning that is not in the list (Schloss, banco, çay), so think about each word.

## An entry

```
[key.lock]
ex: Where is my *key*? | Wo ist mein *Schlüssel*? | ¿Dónde está mi *llave*? | *Anahtarım* nerede?
de: pl Schlüssel
es: near clave, tecla
```

- `ex` has four sentences, in the order English, German, Spanish, Turkish. The stars mark the word.
- A language line has parts with `;` between them. A list has commas, so a phrase in it cannot have a comma.
- `also`: the same meaning at the same level. A learner who types it is right, in every context of this meaning.
- `near`: a possible answer that is not this word. The learner gets a nudge and tries again. Use it for words that a learner of one of the other languages will really type, and for a word that is right only in some contexts: abla is only an older sister, tief is no word for a low table, telefonieren needs mit.
- `var`: another spelling of the lemma (color, kağıt, rüzgar).
- Any other key is a slot with a form by hand: `acc.sg Studenten`, `short buen`.
- `as verb`: this language has a verb where the concept is a phrase or a function word (be-called: heißen, llamarse). The build then makes the verb forms. be, have and can are function words for this reason: Turkish says them with an ending or with var, and a table of olmak would teach "oluyorum" for "I am". Their `tr note` says it to the learner.
- `tr note: ... | ... | ... | ...`: what only this language does with the meaning, for its learners. It is a line of its own, with four texts in the order of `ex`. A word of the language stands in braces, the same words in all four texts: `In Turkish mostly an ending: {doktorum}`. The app shows it only when one of the languages on the card is this one. So what is true for one language only belongs there and not in the hint, which everybody reads. Every language can have one (`de note`, `es note`, `en note`).
- `pl -`: nobody counts this noun in this language, or its plural means something else (Brüste, cambios). The build takes the plural away and sets `uncountable`.
- A line that starts with `#` is a comment.

## Both directions

A learner sees the word of the other language and your lemma as its meaning. So read each concept twelve times, from each language to each other one, and ask: is this true for somebody who knows only this card?

- "guten Tag" is a right answer for "good afternoon", but "good afternoon" is a wrong meaning of "guten Tag", because people say it all day. Greetings, farewells, wishes and polite words do this most of the time.
- When a word is wider in one language, give the other sense a concept of its own (good-day, have-a-nice-day, goodbye.staying), and put the wider one first in the inventory.
- A hint must be true for all four words. "after midday" is a limit, and it is false for "guten Tag". "at four in the afternoon, for example" is a case, and it is true for all of them.
- A word that is right only in one direction does not belong in `also`. "gerne" answers a thank you, but it does not mean "you're welcome" in "Ich male gerne", so it is in `near`.

## The slots

| Language | Noun | Verb | Adjective |
| --- | --- | --- | --- |
| English | `pl` | `pres.she ing past part` | `comp sup`, irregular only |
| German | `pl dat.pl`, and `acc.sg` when it differs | `pres.ich du er wir ihr sie`, `part`, and the fields `aux` and `sep` | none |
| Spanish | `pl` | `pres.` and `indef.` with `yo tu el nosotros vosotros ellos`, `part ger` | `f pl f.pl`, and `short` (buen, gran) |
| Turkish | `pl acc.sg dat.sg loc.sg abl.sg gen.sg poss.1sg poss.2sg poss.3sg` | `yor.` and `past.` with `1sg 2sg 3sg 1pl 2pl 3pl`, `neg.yor.3sg`, `inf` | none |

The build makes the regular forms. By hand:

- Every German plural. The build stops without it. The app shows it with die, so a noun like Erwachsene has the plural Erwachsenen.
- A German noun with -n in the accusative (Student, Nachbar, Name, Junge): `acc.sg`.
- Irregular verbs and nouns: add them to the exceptions table of the language, not to the entry, and add a row to `forms.test.ts`. A German verb with be-, ver-, ent- and so on takes the forms of its simple verb.
- Turkish compounds that end in "its" (yatak odası, sığır eti, buzdolabı): add the `base` to `exceptions/turkish.ts`. The build stops at a phrase that ends like one and is not in the table. It cannot see a compound in one word (buzdolabı), and then it writes "buzdolabılar".

A part of a phrase that goes with the person changes by rule: she brushes *her* teeth, *dişlerimi* fırçalıyorum, estamos *sentados*. A new kind of such a phrase needs a new rule and a test, not a form by hand.

Read the forms of each new word in the JSON file once. The rules do not know when they are wrong.

## The examples

- Eight words or fewer, in all four languages. The four sentences mean the same.
- Use words of this band or lower, function words and names. Run `--words` and read the list. Inflected forms (kleines, evlerini) are fine there. A word from a higher band is not.
- The marked form stands in the sentence once, and it is a form in the slots. It must not stand inside another word either (day in "Today").
- A German separable verb must stay in one piece: use a modal verb or the past (Ich will meine Mutter *anrufen*).
- In English, do not start with a phrase that needs a comma: "We eat on the balcony in summer", not "In summer we ...".
- In Spanish, a sentence must be right in Spain and not odd in Latin America. Use the present: "hoy me he despertado" and "hoy me desperté" each sound wrong to one half of the readers.
- In Turkish, use one ending of the nine slots where you can: "Kız kardeşim okulda", not "Kız kardeşimin".
- Each sentence should say something about the word. "This is a ..." teaches little.
- Do not use the sentences of the course.

## The varieties

- English: British first. American words in `also`, American spelling in `var`.
- Spanish: Spain first. Latin American words in `also` (ordenador: computadora), when they mean the same there and nothing else in Spain. A word that means something else in Spain goes in `near` (calcetín: media, coche: carro) or out.
- German: Germany first. Regional words in `also` (Samstag: Sonnabend).
- Turkish: the spelling of the Turkish Language Association, with the circumflex (kâğıt). The form without it goes in `var`.
- Words for people have the masculine form as the lemma and the feminine form in `also` (Lehrer: Lehrerin).

## Before you say that a band is done

1. Read every entry again as a teacher who does not trust the author. Fix what you find, and say how many you changed.
2. Run the six commands above.
3. Read the Zemberek findings one by one. Some are mistakes in the list. Some words are only unknown to the tool. Today these are book.verb, brush-teeth, can, exchange.goods, hug.verb, introduce, patient.person, print, save.money and teenager. They are in `scripts/content/zemberek/accepted.ts`, each with its reason.
4. Read each finding of `dictionary.ts`. When the list is right, add the finding to `scripts/lexicon/exceptions/dictionary.ts`. A word that the dictionary does not have is a finding too, because a form that the rules got wrong (maked) is mostly no word at all.
