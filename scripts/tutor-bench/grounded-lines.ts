/**
 * The prompts of the written moves as the app builds them: the tutor of the app on the content of this repository, with
 * a port that keeps the request and answers nothing. One JSON line per question, which a runner can send as it is.
 *
 *   node --import tsx scripts/tutor-bench/grounded-lines.ts <out.jsonl>
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AskRequest, ModelPort } from '#app/lib/ai/model/port';
import type { TutorAnchor, TutorModel } from '#app/lib/ai/tutor/contracts';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import { createTutor } from '#app/lib/ai/tutor/tutor';
import { LANGS, type Lang } from '#app/lib/lang';
import { z } from 'zod';
import { createMemoryStore } from '#app/lib/store/memory';
import { tagSchema, teacherNotesSchema, unitSchema } from '../../content/schema';
import { skillKey, type TeacherNotesMap, type Unit } from '#app/lib/tutor/types';
import { repoLexicon } from '../ai-gates/repo-lexicon';
import { GROUNDED } from './grounded-questions';
import { QUESTIONS } from './moves-questions';

const ROOT = join(import.meta.dirname, '..', '..', 'content');
const jsonOf = (path: string) => z.json().parse(JSON.parse(readFileSync(join(ROOT, path), 'utf8')));
const UNIT_FILE = /\.a\d\.\d\d\.json$/u;

const unitsOf = (lang: Lang): Unit[] =>
  readdirSync(join(ROOT, 'course', lang))
    .filter((name) => UNIT_FILE.test(name))
    .map((name) => unitSchema.parse(jsonOf('course/' + lang + '/' + name)));

function loadTeacherNotes(dir: string | undefined, lang: Lang): TeacherNotesMap | null {
  const path = join(dir ?? join(ROOT, 'teacher-notes'), lang + '.json');
  if (!existsSync(path)) return null;
  return teacherNotesSchema.parse(z.json().parse(JSON.parse(readFileSync(path, 'utf8'))));
}

/** A miss needs its exercise. It is put into the unit as one more gap, which is all that the card reads of it. */
function contentOf(lang: Lang, notesDir?: string): TutorContent {
  const extra = GROUNDED[lang].misses.map(([index, unit]) => ({ unit, id: 'bench.' + index, sentence: QUESTIONS[lang].misses[index]?.[0] ?? '' }));
  const units = unitsOf(lang).map((unit): Unit => {
    const own = extra.filter((one) => unit.order === one.unit).map((one) => ({ id: one.id, type: 'gap' as const, gloss: {}, sentence: one.sentence, cue: '', accepted: [], wrong: [] }));
    return Object.assign({}, unit, { items: [...unit.items, ...own] });
  });
  const tags = z.array(tagSchema).parse(jsonOf('course/' + lang + '/tags.json'));
  const notes = loadTeacherNotes(notesDir, lang);
  return {
    units: async () => ({ units, tags }),
    scenes: async () => [],
    lexicon: async () => repoLexicon(),
    teacherNotes: async () => notes,
  };
}

const MODEL: TutorModel = { ref: { connectionId: 'here', model: 'gemma-4-E4B-it' }, provider: 'device', place: 'device', name: null, maker: null, label: 'Gemma 4 E4B', cls: 'small', family: 'gemma-4-e4b' };

interface Question {
  anchor: Exclude<TutorAnchor, { kind: 'scene' | 'free' | 'week' }>;
  question: string | null;
  asked: string;
}

function questionsOf(lang: Lang): Question[] {
  const set = GROUNDED[lang];
  const all = QUESTIONS[lang];
  const unitId = (order: number): string => lang + '.a1.' + String(order).padStart(2, '0');
  const caseOf = <Set extends readonly unknown[]>(cases: Set, index: number): Set[number] => {
    const found = cases[index];
    if (found === undefined) throw new Error('No case ' + index + ' in ' + lang);
    return found;
  };
  return [
    ...set.words.map((index): Question => {
      const [lemma, meaning, question] = caseOf(all.words, index);
      return { anchor: { kind: 'word', lang, lemma: lemma.replace(/^(?:der|die|das|el|la) /u, ''), itemId: null, conceptId: null }, question, asked: 'The word "' + lemma + '" (' + meaning + ')' };
    }),
    ...set.sentences.map((index): Question => {
      const [text, translation, question] = caseOf(all.sentences, index);
      return { anchor: { kind: 'sentence', lang, text, translation, translationLang: all.explainIn, entryId: null }, question, asked: 'The sentence "' + text + '" (' + translation + ')' };
    }),
    ...set.rules.map(([index, order]): Question => {
      const [title, , question] = caseOf(all.rules, index);
      return { anchor: { kind: 'rule', lang, unitId: unitId(order) }, question, asked: 'The rule "' + title + '"' };
    }),
    ...set.misses.map(([index, order, errorTag]): Question => {
      const [exercise, right, typed] = caseOf(all.misses, index);
      const anchor = { kind: 'miss', lang, itemKey: skillKey(lang, unitId(order)), exerciseId: 'bench.' + index, typed, right, errorTag } as const;
      return { anchor, question: null, asked: 'The exercise "' + exercise + '". The right answer is "' + right + '". The learner typed "' + typed + '", which is wrong.' };
    }),
  ];
}

/** The first request of the move. A guard would ask a second time, so later ones are dropped. */
async function requestOf(lang: Lang, { anchor, question }: Question, notesDir?: string): Promise<AskRequest> {
  let kept: AskRequest | null = null;
  const port: ModelPort = {
    ask: async (_ref, request) => {
      kept ??= request;
      return { ok: true, text: 'ok', finish: 'stop', usage: { inputTokens: null, outputTokens: null, usd: 0, usdFrom: 'free' }, schemaLevel: null, model: MODEL.ref.model, ms: { first: 0, total: 0 } };
    },
    info: async () => null,
  };
  const store = createMemoryStore();
  await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: lang, explainIn: QUESTIONS[lang].explainIn, lookupsIn: true });
  const tutor = createTutor({
    store,
    content: contentOf(lang, notesDir),
    port,
    check: () => null,
    info: ({ family }) => ({ standing: 'untested', family, lang, samples: null, wrong: null, misfit: null, readBy: null }),
    model: async () => MODEL,
    talk: { secondLook: async () => ({ state: 'no-model' }), openTalk: async () => null },
    wishText: () => '',
    slotText: ({ key }) => key,
  });
  await tutor.ask(anchor, { question });
  if (kept === null) throw new Error('Nothing was asked.');
  return kept;
}

async function main(): Promise<void> {
  const [out, notesDir] = process.argv.slice(2);
  if (out === undefined) throw new Error('It needs a file to write.');
  const lines: string[] = [];
  for (const lang of LANGS) {
    for (const [index, one] of questionsOf(lang).entries()) {
      const { purpose, system, messages, maxTokens, temperature } = await requestOf(lang, one, notesDir);
      const move = purpose.replace('tutor:', '');
      lines.push(JSON.stringify({ id: [move, lang, index].join(' '), move, lang, explainIn: QUESTIONS[lang].explainIn, asked: one.asked, question: one.question, anchor: one.anchor, system, messages, maxTokens, temperature }));
    }
  }
  writeFileSync(out, lines.join('\n') + '\n');
  console.log(lines.length + ' lines to ' + out);
}

await main();
