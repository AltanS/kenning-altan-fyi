# STYLE: how content text is written

Read SPEC.md first. This file holds only what SPEC.md does not say.

## Inked parts

Bars enclose the part of a word the lesson is about: `okul|a|`, `durağ|a|`, `|ge|mach|t|`, `Ich steh|e| um sieben |auf|.`

- Allowed in `rule.examples`, `rule.table`, `mix` and the form tables of the word list.
- Never in `accepted` or `wrong`. There a bar belongs to the pattern `[a|b]`.
- The number of bars in one text is even. The check rejects anything else.
- Ink the ending or the changed part, not the whole word. A word with no lesson in it has no bars.

## Braces

`{okula}` in a rule body means "this is text in the learned language". It says nothing about ink.

## Voice

- Explanations say "you" in English and "du" in German.
- One idea in one sentence. Plain verbs. No long dash, no exclamation mark.
- Never say that the learner failed, and never say that something is easy.
- Never print a wrong form on a rule card.
- Do not claim more than was checked. A unit that no fluent person has read has no `readBy`.

## Closed and open

`gap`, `choose` and `form` are closed: an answer that is not in the key counts as a miss. So the key must be complete.
If a gap has right answers you cannot list, set `open: true` or change the sentence.
