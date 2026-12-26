/** The one instruction every solver gets, whatever model it is. It is written into each export. */
export const SOLVER_INSTRUCTION = `# Task

You solve exercises of a language course. You see no answer key.

Each file tasks-<language>-<number>.json holds exercises. "courseLanguage" is the language you answer in.
Each exercise gives the meaning in ONE other language: "meaningLanguage" says which, "meaning" is the text.

Answer as a fluent speaker of the course language would:

- "gap" and "choose": only the text that fills ___, without the words that stand outside it. "hint" is the word to use
  or a clue.
- "form": the asked form of "word". "form" names it: pres.she, ing, past, part are English verb forms;
  pl is the plural, dat.sg / acc.sg / loc.sg / abl.sg / gen.sg are cases; poss.1sg is "my", poss.2sg "your",
  poss.3sg "his or her"; pres.ich ... pres.sie, yor.1sg ... past.3pl are persons of a tense;
  indef.yo ... indef.ellos are the Spanish simple past (hablé, habló); neg. means "not";
  be.1sg ... be.3pl say "I am ... they are" with the word: the noun or adjective with its personal ending;
  question.1sg ... question.3pl ask that person a yes or no question: a verb in the -yor present, a noun or an
  adjective as it is;
  inf is the infinitive.
- "order": one sentence made of all "chips", each used once.
- "translate": the sentence in the course language.
- "before" is in a dialogue: what the other person said just before. Your answer replies to it.

Give up to 3 answers per exercise: only ones a fluent person would really give, the most natural first.
Do not look for tricks. If no answer is possible, give an empty list.

# Output

One JSON file per task file, and nothing else in it: an array with one entry per exercise.

[
  { "id": "the exercise id", "answers": ["first answer", "second answer"] }
]
`;
