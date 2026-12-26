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
pnpm cli content check content/lexicon                 # the official check, with Zemberek for Turkish
```

## The state

Band 1 is complete (500 entries). Bands 2 and 3 have their inventory rows only. When a band is complete, add it to `COMPLETE_BANDS` in `scripts/lexicon/build.ts`. From then on a missing entry is an error. Two authors can work at the same time, because each topic and band has its own file.

## The inventory

- German and Spanish nouns have their article: `der Schlüssel`, `la llave`.
- `(pl)`: only used in the plural, `las gafas(pl)`.
- `el agua(f)`: feminine, but with el.
- `el/la dentista`, `der/die Erwachsene`: one form for men and women. The list stores no gender, so the exercise does not ask for the article.
- No article where people use none: `internet`, `enero`.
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
- `also`: the same meaning at the same level. The learner gets it right.
- `near`: a possible answer that is not this word. The learner gets a nudge and tries again. Use it for words that a learner of one of the other languages will really type.
- `var`: another spelling of the lemma (color, kağıt, rüzgar).
- Any other key is a slot with a form by hand: `acc.sg Studenten`, `short buen`.
- `pl -`: nobody counts this noun in this language. The build takes the plural away and sets `uncountable`.
- A line that starts with `#` is a comment.

## The slots

| Language | Noun | Verb | Adjective |
| --- | --- | --- | --- |
| English | `pl` | `pres.she ing past part` | `comp sup`, irregular only |
| German | `pl dat.pl`, and `acc.sg` when it differs | `pres.ich du er wir ihr sie`, `part`, and the fields `aux` and `sep` | none |
| Spanish | `pl` | `pres.` and `indef.` with `yo tu el nosotros vosotros ellos`, `part ger` | `f pl f.pl`, and `short` (buen, gran) |
| Turkish | `pl acc.sg dat.sg loc.sg abl.sg gen.sg poss.1sg poss.2sg poss.3sg` | `yor.` and `past.` with `1sg 2sg 3sg 1pl 2pl 3pl`, `neg.yor.3sg`, `inf` | none |

The build makes the regular forms. By hand:

- Every German plural. The build stops without it.
- A German noun with -n in the accusative (Student, Nachbar, Name, Junge): `acc.sg`.
- Irregular verbs and nouns: add them to the exceptions table of the language, not to the entry, and add a row to `forms.test.ts`. A German verb with be-, ver-, ent- and so on takes the forms of its simple verb.
- Turkish compounds that end in "its" (yatak odası, buzdolabı): add the `base` to `exceptions/turkish.ts`. Without it the build writes "yatak odasılar".

Read the forms of each new word in the JSON file once. The rules do not know when they are wrong.

## The examples

- Eight words or fewer, in all four languages. The four sentences mean the same.
- Use words of this band or lower, function words and names. Run `--words` and read the list. Inflected forms (kleines, evlerini) are fine there. A word from a higher band is not.
- The marked form stands in the sentence once, and it is a form in the slots. It must not stand inside another word either (day in "Today").
- A German separable verb must stay in one piece: use a modal verb or the past (Ich will meine Mutter *anrufen*).
- In Turkish, use one ending of the nine slots where you can: "Kız kardeşim okulda", not "Kız kardeşimin".
- Each sentence should say something about the word. "This is a ..." teaches little.
- Do not use the sentences of the course.

## The varieties

- English: British first. American words in `also`, American spelling in `var`.
- Spanish: Spain first. Latin American words in `also` (coche: carro, auto).
- German: Germany first. Regional words in `also` (Samstag: Sonnabend).
- Turkish: the spelling of the Turkish Language Association, with the circumflex (kâğıt). The form without it goes in `var`.
- Words for people have the masculine form as the lemma and the feminine form in `also` (Lehrer: Lehrerin).

## Before you say that a band is done

1. Read every entry again as a teacher who does not trust the author. Fix what you find, and say how many you changed.
2. Run the five commands above.
3. Read the Zemberek findings one by one. Some are mistakes in the list. Some words (ilaç, tabela, klavye) are only unknown to the tool.
