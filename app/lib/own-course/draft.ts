/**
 * What a model writes for an own course, step by step. The app turns it into the stored file of `format.ts`.
 *
 * These shapes go to the provider as strict JSON schemas. So every field is required, "nothing" is null, and
 * no rule stands in the schema that some provider refuses, such as a minimum length: `check.ts` holds those. `z.int()`
 * is such a rule too, because zod writes its smallest and largest number.
 * A plain union and not a discriminated one: zod writes that as `oneOf`, and Anthropic refuses `oneOf`.
 * The descriptions are part of the prompt. A model reads them next to the field.
 */
import { z } from 'zod';

import type { JsonAsk } from '#app/lib/ai/model/port';
import { portableSchema, schemaName } from '#app/lib/ai/model/schema';

const said = (text: string) => z.string().describe(text);

export const wrongDraft = z.strictObject({
  answer: said('A wrong answer that a learner would really give.'),
  mistake: said('The id of the mistake from "mistakes".'),
});

const shared = {
  before: z
    .strictObject({ who: said('Who says it: a name or a role, in the explanation language.'), text: said('What the other person just said, in the course language. 12 words or fewer.'), meaning: said('Its meaning in the explanation language.') })
    .nullable()
    .describe('What the other person said just before, when the learner answers it or passes it on. Else null.'),
  situation: z.string().nullable().describe('One short sentence in the explanation language that is shown above the exercise. Needed when the meaning alone does not decide the answer, for example who saw it and who only heard it. Else null.'),
  meaning: said('The meaning of the whole sentence in the explanation language, natural and complete.'),
  wrong: z.array(wrongDraft),
  other: z
    .array(z.strictObject({ answer: said('Right in the course language and possible in this situation, but another shade or not the form of this part.'), says: said('What it says differently, one sentence in the explanation language.') }))
    .describe('At most 2 answers that are never counted as a mistake and are not the answer either. The learner reads "says" and tries again. Empty when there is none, and always empty in a "choose".'),
  why: z.string().nullable().describe('One extra sentence in the explanation language, only when the text of the mistake does not explain this answer. Else null.'),
};
const hint = z.string().nullable().describe('The base word of the answer in the course language, as a dictionary has it, and nothing else. Never the answer, never a list to pick from, never an instruction. null when there is no base word.');
const answers = z.array(z.string()).describe('Every right answer, the most natural one first.');

export const itemDraft = z.union([
  z.strictObject({ type: z.literal('choose'), sentence: said('The sentence in the course language with exactly one ___ in it.'), hint, answer: said('The one right option.'), ...shared }),
  z.strictObject({ type: z.literal('gap'), sentence: said('The sentence in the course language with exactly one ___ in it.'), hint, answers, ...shared }),
  z.strictObject({ type: z.literal('order'), chips: z.array(z.string()).describe('The words of the sentence, 5 to 7 chips, written as inside the sentence: lower case except names, no final mark. Every answer uses each chip exactly once.'), answers, ...shared }),
  z.strictObject({ type: z.literal('translate'), answers, ...shared }),
]);

export const planDraft = z.strictObject({
  answer: z.enum(['course', 'ask', 'refuse']).describe('"course": you can teach this. "ask": the wish can mean two different things. "refuse": it is not about learning this language.'),
  reply: z.string().nullable().describe('For "ask" one question to the learner, for "refuse" one sentence that says why. In the explanation language, without braces. null for "course".'),
  choices: z.array(z.string()).nullable().describe('For "ask" 2 or 3 short answers to your question, in the explanation language, for the learner to tap. Else null.'),
  title: said('The title in the explanation language, 50 characters or fewer.'),
  goal: said('What the learner can do after the course, one sentence, starting with a verb.'),
  name: said('What grammars call this topic, in the course language and in the explanation language.'),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1']),
  assumes: z.array(z.string()).describe('What the learner must know before, 0 to 4 short lines.'),
  notHere: said('One sentence for the learner in the explanation language: what belongs to this topic but is not in this course. Empty text when nothing is left out.'),
  tags: z.array(z.string()).describe('3 to 6 words that a learner would type to find this course, in the explanation language and in the course language, lower case.'),
  rough: z.boolean().describe('True when the course has rough or rude words.'),
  parts: z.array(
    z.strictObject({
      title: said('50 characters or fewer.'),
      goal: said('One sentence, starting with a verb.'),
      teaches: said('The one rule of this part, stated exactly, with the forms. This is a note for the writer of the part.'),
      leavesOut: said('What belongs to a later part or to no part, so that no exercise needs it.'),
      scene: said('Where the sentences of this part play and 6 first names for it. Each part gets another place and other names, so that two parts never write the same sentence.'),
    }),
  ).describe('1 to 4 parts. Each one teaches one thing and builds on the ones before.'),
});

/** A course without parts and a "no" without a reason are no answer that a screen could show, so they are asked for again. */
export const planAnswer = planDraft.refine((plan) => (plan.answer === 'course' ? plan.parts.length > 0 : Boolean(plan.reply?.trim())), 'the answer does not fit the rest of the plan');

export const partDraft = z.strictObject({
  rule: z.strictObject({
    short: said('The rule in one sentence, 110 characters or fewer.'),
    body: said('60 to 160 words in short paragraphs. Forms of the course language stand in {braces}.'),
    table: z.strictObject({ head: z.array(z.string()), rows: z.array(z.array(z.string())) }).nullable().describe('Up to 8 rows that show the forms, bars around the changed part. null when a table does not help.'),
    examples: z.array(z.strictObject({ target: said('A sentence in the course language, bars around the part the rule is about.'), meaning: said('Its meaning.') })).describe('4 examples.'),
    mixUp: z
      .strictObject({
        one: z.strictObject({ target: z.string(), meaning: z.string(), says: said('What this one says, one short sentence.') }),
        other: z.strictObject({ target: z.string(), meaning: z.string(), says: said('What the other one says, one short sentence.') }),
      })
      .nullable()
      .describe('The pair that learners mix up, side by side. null when there is none.'),
  }),
  mistakes: z.array(z.strictObject({ id: said('Short, lower case, with hyphens.'), say: said('The rule behind the mistake in one or two sentences. It is shown after this wrong answer.') })).describe('3 to 6 mistakes that learners really make here.'),
  words: z.array(z.strictObject({ word: said('Dictionary form, nouns with their article if the language has one.'), meaning: z.string() })).describe('Words in the exercises that a learner of this level may not know, up to 12.'),
  items: z.array(itemDraft).describe('The exercises, as many as the task asks for.'),
  dialogue: z
    .strictObject({
      title: z.string(),
      setting: said('Who talks and where, one sentence in the explanation language.'),
      lines: z.array(z.strictObject({ who: z.string(), text: said('One line in the course language, bars around the forms of the course.'), meaning: z.string() })),
    })
    .nullable()
    .describe('A short talk that uses the rule as people do. Only when the task asks for it, else null.'),
});

export const solverDraft = z.strictObject({
  solved: z.array(
    z.strictObject({
      id: z.string(),
      answers: z.array(z.string()).describe('Up to 3 answers, the most natural one first.'),
      remark: z.string().nullable().describe('Only when the exercise is unclear, unnatural or wrong: say what, in one sentence. Else null.'),
    }),
  ),
});

/** What the reader of all sentences marks. The reason comes first: a model that has named the fault writes the right form more often. */
export const readingDraft = z.strictObject({
  wrong: z.array(
    z.strictObject({
      n: z.number().describe('The number of the line.'),
      why: said('What is wrong in it, one short sentence.'),
      right: said('The whole line as it has to be, without its number.'),
    }),
  ),
});

export const rulingDraft = z.strictObject({
  rulings: z.array(
    z.strictObject({
      id: z.string(),
      ruling: z.enum(['keep', 'replace', 'drop']).describe('"keep": the exercise is right and the solver is wrong. "replace": write it anew in "item". "drop": it cannot be saved.'),
      because: said('One sentence.'),
      item: itemDraft.nullable().describe('The whole new exercise for "replace", else null.'),
    }),
  ).describe('One for each exercise that you were given. Empty when there was none.'),
  texts: z.array(
    z.strictObject({
      n: z.number().describe('The number of the text.'),
      because: said('One sentence.'),
      right: z.string().nullable().describe('The whole text as it has to be, with its bars. null: it is right as it stands.'),
    }),
  ).describe('One for each text of the card and the dialogue that you were given. Empty when there was none.'),
});

export const wrongCheckDraft = z.strictObject({
  said: z.array(
    z.strictObject({
      id: z.string(),
      answer: said('The candidate, exactly as it was given.'),
      differs: said('What it says differently from the most usual answer, one sentence, or "the same".'),
      isStandard: z.boolean().describe('true: a grammar of the standard language has this form. false: people only say it.'),
    }),
  ),
});

/** The schema of one step as a question carries it. */
export function jsonAskOf(step: string, draft: z.ZodType): JsonAsk {
  return { name: schemaName(step), schema: portableSchema(draft) };
}

/** A whole course in one answer, for a reader who pastes the prompt into a chat of their own. */
export const wholeDraft = planDraft.pick({ title: true, goal: true, name: true, level: true, assumes: true, notHere: true, tags: true, rough: true }).extend({
  parts: z.array(partDraft.extend({ title: said('50 characters or fewer.'), goal: said('One sentence, starting with a verb.') })).describe('1 to 4 parts. Each one teaches one thing and builds on the ones before.'),
});

export type WholeDraft = z.infer<typeof wholeDraft>;
export type PlanDraft = z.infer<typeof planDraft>;
export type PartDraft = z.infer<typeof partDraft>;
export type ItemDraft = z.infer<typeof itemDraft>;
export type SolverDraft = z.infer<typeof solverDraft>;
export type RulingDraft = z.infer<typeof rulingDraft>;
export type ReadingDraft = z.infer<typeof readingDraft>;
