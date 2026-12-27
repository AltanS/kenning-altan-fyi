/**
 * The written moves of the tutor, asked over OpenRouter and written down to be read by a person.
 *
 *   node --import tsx scripts/tutor-bench/moves-run.ts <out.jsonl> [moves=a,b] [langs=de,tr] [classes=small] [n=20]
 *
 * It needs OPENROUTER_API_KEY, stops at its own limit of money, and is run by hand only.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';

import { styleOf, type ModelClass, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import { askRule } from '#app/lib/ai/tutor/moves/ask-rule';
import { askSentence } from '#app/lib/ai/tutor/moves/ask-sentence';
import { askWord } from '#app/lib/ai/tutor/moves/ask-word';
import { explainMiss } from '#app/lib/ai/tutor/moves/explain-miss';
import { moreExamples } from '#app/lib/ai/tutor/moves/more-examples';
import type { AskInput, Prompt } from '#app/lib/ai/tutor/moves/move';
import { secondTranslation } from '#app/lib/ai/tutor/moves/second-translation';
import { sentenceParts } from '#app/lib/ai/tutor/moves/sentence-parts';
import { weekLesson } from '#app/lib/ai/tutor/moves/week-lesson';
import { THINKING_ROOM } from '#app/lib/ai/model/port';
import { LANGS, type Lang } from '#app/lib/lang';
import { PARALLEL, QUESTIONS, type QuestionSet } from './moves-questions';

const MODELS = {
  small: 'qwen/qwen3.5-9b',
  middle: 'google/gemini-3.8-flash',
  capable: 'anthropic/claude-sonnet-5.6',
} as const satisfies Record<ModelClass, string>;

const MOVES = ['ask-word', 'ask-sentence', 'ask-rule', 'explain-miss', 'week-lesson', 'sentence-parts', 'more-examples', 'second-translation'] as const satisfies readonly TutorMove[];
type Move = (typeof MOVES)[number];

const MOST_USD = 4.2;
const AT_ONCE = 8;
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + (process.env.CHROME_MAJOR ?? '150') + '.0.0.0 Safari/537.36';

/** For examples only. Said shorter, a model puts the word into its own explanation: "so sen add -de". */
const ADDRESS = {
  de: ' An example that speaks to a person uses "du".',
  es: ' An example that speaks to a person is informal, and leaves out "tú" as a native speaker does.',
  tr: ' An example that speaks to a person is informal, and leaves out "sen" as a native speaker does.',
  en: '',
} as const satisfies Record<Lang, string>;

const answerSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullable() })).min(1),
  usage: z.object({ cost: z.number().optional() }).optional(),
});

interface Job {
  id: string;
  move: Move;
  lang: Lang;
  cls: ModelClass;
  asked: string;
  build: (input: Omit<AskInput, 'facts' | 'question'>) => Prompt | null;
}

type Case = Pick<Job, 'asked' | 'build'>;
type BuildInput = Parameters<Job['build']>[0];

const pairsOf = (lang: Lang): (readonly [Lang, string, string])[] =>
  LANGS.filter((to) => to !== lang).flatMap((to) => PARALLEL.map((one) => [to, one[lang], one[to]] as const));

const facts = (lines: readonly string[], lang: Lang): string[] => [...lines, 'Level A2.' + ADDRESS[lang]];

function casesOf(move: Move, lang: Lang, set: QuestionSet): Case[] {
  switch (move) {
    case 'ask-word':
      return set.words.map(([word, meaning, question]) => ({
        asked: word + ' | ' + (question ?? '-'),
        build: (input) => askWord({ ...input, question, facts: facts(['Word: ' + word, 'Meaning: ' + meaning], lang) }),
      }));
    case 'ask-sentence':
      return set.sentences.map(([sentence, translation, question]) => ({
        asked: sentence + ' | ' + (question ?? '-'),
        build: (input) => askSentence({ ...input, question, facts: facts(['Sentence: ' + sentence, 'Translation: ' + translation], lang) }),
      }));
    case 'ask-rule':
      return set.rules.map(([title, short, question]) => ({
        asked: title + ' | ' + (question ?? '-'),
        build: (input) => askRule({ ...input, question, facts: facts(['Rule, ' + title + ': ' + short], lang) }),
      }));
    case 'explain-miss':
      return set.misses.map(([exercise, right, typed, rule]) => ({
        asked: exercise + ' | right ' + right + ' | typed ' + typed,
        build: (input) => explainMiss({ ...input, question: null, typed, facts: facts(['Exercise: ' + exercise, 'Right answer: ' + right, 'The rule behind this mistake: ' + rule], lang) }),
      }));
    case 'week-lesson':
      return set.misses.map((first, index) => {
        const chosen = [first, set.misses[(index + 7) % set.misses.length], set.misses[(index + 13) % set.misses.length]].filter((miss) => miss !== undefined);
        const lines = chosen.map(([, right, , rule], place) => 'Missed ' + (4 - place) + ' times, the answer "' + right + '": ' + rule);
        return { asked: chosen.map((miss) => miss[1]).join(', '), build: (input) => weekLesson({ ...input, question: null, facts: facts(lines, lang) }) };
      });
    case 'sentence-parts':
      // The first twenty are the hard sentences, then the same five sentences against each of the three other languages.
      return [
        ...set.sentences.map(([sentence, translation]) => ({
          asked: sentence + ' | ' + translation,
          build: (input: BuildInput) => sentenceParts({ sentence, lang, translation, translationLang: input.explainIn }),
        })),
        ...pairsOf(lang).map(([to, sentence, translation]) => ({
          asked: to + ': ' + sentence + ' | ' + translation,
          build: () => sentenceParts({ sentence, lang, translation, translationLang: to }),
        })),
      ];
    case 'second-translation':
      return pairsOf(lang).map(([to, text]) => ({ asked: to + ': ' + text, build: () => secondTranslation({ text, from: lang, to, facts: null }) }));
    case 'more-examples':
      return set.words.map(([text, meaning]) => ({
        asked: text + ' (' + meaning + ')',
        build: (input) => moreExamples({ style: input.style, lang, level: input.level, phrase: { text, meaning } }),
      }));
  }
}

async function run(job: Job, key: string): Promise<{ text: string; usd: number; finish: string | null }> {
  const style = styleOf(job.move, { model: MODELS[job.cls], place: 'cloud' });
  const prompt = job.build({ style, lang: job.lang, explainIn: QUESTIONS[job.lang].explainIn, level: 'A2', hasRule: false, history: [] });
  if (prompt === null) throw new Error('No prompt for ' + job.id);
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': BROWSER },
    body: JSON.stringify({
      model: MODELS[job.cls],
      messages: [{ role: 'system', content: prompt.system }, ...prompt.messages],
      // Gemini and Claude do not let OpenRouter switch thinking off. Then the weakest value is what 'off' means, with room.
      max_tokens: style.maxTokens + (job.cls === 'small' ? 0 : THINKING_ROOM),
      temperature: style.temperature,
      reasoning: job.cls === 'small' ? { enabled: false } : { effort: 'low' },
      provider: { data_collection: 'deny' },
      usage: { include: true },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error(response.status + ' ' + (await response.text()).slice(0, 200));
  const parsed = answerSchema.parse(await response.json());
  const [choice] = parsed.choices;
  return { text: choice?.message.content ?? '', usd: parsed.usage?.cost ?? 0, finish: choice?.finish_reason ?? null };
}

const listOf = <Value extends string>(name: string, all: readonly Value[]): readonly Value[] => {
  const asked = process.argv.find((part) => part.startsWith(name + '='))?.slice(name.length + 1).split(',');
  return asked === undefined ? all : all.filter((value) => asked.includes(value));
};

async function main(): Promise<void> {
  const out = process.argv[2];
  const key = process.env.OPENROUTER_API_KEY;
  if (out === undefined || key === undefined) throw new Error('It needs a file to write and OPENROUTER_API_KEY.');
  const limit = Number(process.argv.find((part) => part.startsWith('n='))?.slice(2) ?? '20');
  const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((line) => z.object({ id: z.string() }).parse(JSON.parse(line)).id) : []);
  const jobs: Job[] = listOf('moves', MOVES).flatMap((move) =>
    listOf('langs', LANGS).flatMap((lang) =>
      listOf('classes', ['small', 'middle', 'capable'] as const).flatMap((cls) =>
        casesOf(move, lang, QUESTIONS[lang])
          .slice(0, limit === 20 && (move === 'sentence-parts' || move === 'second-translation') ? undefined : limit)
          .map((one, index): Job => Object.assign(one, { id: [move, lang, cls, index].join(' '), move, lang, cls })),
      ),
    ),
  );
  const todo = jobs.filter((job) => !done.has(job.id));
  let spent = 0;
  let failed = 0;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < todo.length && spent < MOST_USD && failed < 30) {
      const job = todo[next];
      next += 1;
      if (job === undefined) return;
      try {
        const answer = await run(job, key);
        spent += answer.usd;
        appendFileSync(out, JSON.stringify({ id: job.id, asked: job.asked, ...answer }) + '\n');
      } catch (error) {
        failed += 1;
        console.error(job.id, error instanceof Error ? error.message : 'failed');
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  console.log('asked ' + next + ' of ' + todo.length + ', failed ' + failed + ', dollars ' + spent.toFixed(3));
}

await main();
