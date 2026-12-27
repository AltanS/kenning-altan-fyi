/**
 * The experiment of the teacher's notes: a strong model writes what learners ask about a word or a unit, a second one
 * strikes what is wrong, and the small model is asked to answer from the notes. The writer never sees a question.
 *
 *   node --import tsx scripts/tutor-bench/teacher-notes.ts <write|compare|lines|cover> <folder of before.jsonl>
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { fittingUnits, targetWordsOf } from '#app/lib/ai/tutor/rule-facts';
import { wordForms } from '#app/lib/ai/tutor/word-forms';
import type { Concept } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { LANGS, plain, type ExplainLang, type Lang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import type { Unit } from '#app/lib/tutor/types';
import { conceptSchema, unitSchema } from '../../content/schema';
import { createPurse, each } from './openrouter';

const CHECKER = 'openai/gpt-6.2-sol';
const WRITERS = ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6'] as const;
const MOST_USD = 11;
const MOST_OTHER_WORDS = 2;
const COMPARED = 10;
const NAMES = { en: 'English', de: 'German', tr: 'Turkish', es: 'Spanish' } as const satisfies Record<Lang, string>;
/** A note is read by a learner of another language, so German is not explained in German. */
const EXPLAINED = { tr: ['en', 'de'], es: ['en', 'de'], de: ['en'], en: ['de'] } as const satisfies Record<Lang, readonly ExplainLang[]>;

const ROOT = join(import.meta.dirname, '..', '..', 'content');
const jsonOf = (path: string) => z.json().parse(JSON.parse(readFileSync(join(ROOT, path), 'utf8')));
const concepts = readdirSync(join(ROOT, 'lexicon/concepts')).flatMap((name) => z.array(conceptSchema).parse(jsonOf('lexicon/concepts/' + name)));
const lexicon = createLexicon({ schema: 1, version: 'bench', phrases: [], concepts });
const unitsOf = (lang: Lang): Unit[] =>
  readdirSync(join(ROOT, 'course', lang))
    .filter((name) => /\.a\d\.\d\d\.json$/u.test(name))
    .map((name) => unitSchema.parse(jsonOf('course/' + lang + '/' + name)));

const anchorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('word'), lang: z.enum(LANGS), lemma: z.string() }),
  z.object({ kind: z.literal('sentence'), lang: z.enum(LANGS), text: z.string() }),
  z.object({ kind: z.literal('rule'), lang: z.enum(LANGS), unitId: z.string() }),
  z.object({ kind: z.literal('miss'), lang: z.enum(LANGS), itemKey: z.string(), right: z.string() }),
]);
const askSchema = z.object({ id: z.string(), lang: z.enum(LANGS), explainIn: z.enum(['en', 'de']), asked: z.string(), question: z.string().nullable(), anchor: anchorSchema });
type Ask = z.infer<typeof askSchema>;
const lineSchema = z.object({ id: z.string(), system: z.string(), messages: z.array(z.object({ role: z.string(), content: z.string() })) }).loose();

const sectionsSchema = z.object({
  use: z.array(z.string()).default([]),
  mixups: z.array(z.string()).default([]),
  mistakes: z.array(z.string()).default([]),
  combinations: z.array(z.string()).default([]),
  good: z.array(z.string()).default([]),
});
type Sections = z.infer<typeof sectionsSchema>;
const SECTIONS = ['use', 'mixups', 'mistakes', 'combinations', 'good'] as const;
const HEADS = {
  word: { use: 'Use', mixups: 'Mixed up with', mistakes: 'Typical mistakes', combinations: 'Fixed combinations', good: 'Good to know' },
  unit: { use: 'Why', mixups: 'Against the neighbour rule', mistakes: 'Typical mistakes', combinations: 'Exceptions', good: 'Good to know' },
} as const;

const versionsSchema = z.object({ en: sectionsSchema.optional(), de: sectionsSchema.optional() });
const noteSchema = z.object({ key: z.string(), writer: z.string(), versions: versionsSchema });
const strikes = z.array(z.object({ lang: z.enum(['en', 'de']), section: z.enum(SECTIONS), index: z.number(), why: z.string() }));
const checkedSchema = noteSchema.extend({ claims: z.number(), struck: strikes });
type Checked = z.infer<typeof checkedSchema>;

const read = <Row>(path: string, schema: z.ZodType<Row>): Row[] =>
  existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => schema.parse(JSON.parse(line))) : [];
const jsonIn = (text: string) => z.json().parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));

// ───────────────────────── what is looked up ─────────────────────────

const conceptOf = (word: string, lang: Lang): Concept | null => lexicon.words(word, lang)[0]?.concept ?? lexicon.forms(word, lang)[0]?.concept ?? null;

/** The words of the question that the list knows, in the learned language first and then in the learner's. */
function otherWords({ question, lang, explainIn }: { question: string; lang: Lang; explainIn: ExplainLang }): Concept[] {
  const tokens = targetWordsOf(question).split(/[^\p{L}]+/u).filter((token) => token.length > 1);
  const found = [...tokens.map((token) => conceptOf(token, lang)), ...tokens.map((token) => conceptOf(token, explainIn))];
  return [...new Map(found.flatMap((concept) => (concept === null ? [] : [[concept.id, concept] as const]))).values()];
}

function unitOf(ask: Ask, units: readonly Unit[]): Unit | null {
  const { anchor, lang } = ask;
  const text = anchor.kind === 'sentence' ? anchor.text : '';
  const named = anchor.kind === 'rule' ? anchor.unitId : anchor.kind === 'miss' ? anchor.itemKey.split(':').find((part) => part.startsWith(lang + '.')) : undefined;
  const byName = units.find(({ id }) => id === named);
  if (byName !== undefined) return byName;
  const question = ask.question ?? '';
  const slots = wordForms({ text: text + ' ' + targetWordsOf(question), lang, explainIn: ask.explainIn, lexicon }).slots;
  const inSentence = rulesInLine({ text, lang, lexicon, units }).map(({ id }) => id);
  return fittingUnits({ units, question, named: [], slots, inSentence })[0] ?? null;
}

/** "word tr ev-house" or "unit tr.a1.04": the key of a note. */
const wordKey = (concept: Concept, lang: Lang): string => 'word ' + lang + ' ' + concept.id;

function keysOf(ask: Ask): string[] {
  const { anchor, lang, explainIn } = ask;
  const own = anchor.kind === 'word' ? conceptOf(anchor.lemma, lang) : null;
  const others = otherWords({ question: ask.question ?? '', lang, explainIn }).filter(({ id }) => id !== own?.id);
  const unit = unitOf(ask, unitsOf(lang));
  return [
    ...(own === null ? [] : [wordKey(own, lang)]),
    ...others.slice(0, MOST_OTHER_WORDS).map((concept) => wordKey(concept, lang)),
    ...(unit === null ? [] : ['unit ' + unit.id]),
  ];
}

// ───────────────────────── writing and checking ─────────────────────────

const shuffled = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The touched keys, as many other words to distract, and every unit. */
function wanted(asks: readonly Ask[]): string[] {
  const touched = new Set(asks.flatMap(keysOf));
  const others = LANGS.flatMap((lang) => {
    const own = [...touched].filter((key) => key.startsWith('word ' + lang + ' ')).length;
    const rest = concepts.map((concept) => wordKey(concept, lang)).filter((key) => !touched.has(key));
    return rest.toSorted((a, b) => shuffled(a).localeCompare(shuffled(b))).slice(0, own);
  });
  const units = LANGS.flatMap((lang) => unitsOf(lang).map(({ id }) => 'unit ' + id));
  return [...new Set([...touched, ...units, ...others])];
}

interface Subject {
  kind: 'word' | 'unit';
  lang: Lang;
  about: string;
}

function subjectOf(key: string): Subject {
  const [kind, first = '', second = ''] = key.split(' ');
  if (kind === 'unit') {
    const lang = z.enum(LANGS).parse(first.split('.')[0]);
    const units = unitsOf(lang);
    const unit = units.find(({ id }) => id === first);
    if (unit === undefined) throw new Error('No unit ' + first);
    const about = JSON.stringify({ title: unit.title.en, rule: unit.rule.short.en, table: unit.rule.table?.rows, text: unit.rule.body.en, otherUnitsOfTheCourse: units.filter(({ id }) => id !== first).map(({ title }) => title.en) });
    return { kind: 'unit', lang, about };
  }
  const lang = z.enum(LANGS).parse(first);
  const concept = lexicon.concept(second);
  if (concept === null) throw new Error('No concept ' + second);
  const word = concept.words[lang];
  const about = JSON.stringify({ word: word.lemma, article: word.article, partOfSpeech: concept.pos, english: concept.words.en.lemma, german: concept.words.de.lemma, forms: Object.values(word.forms).map(plain), example: concept.example[lang] });
  return { kind: 'word', lang, about };
}

function writerRules({ kind, lang }: Subject): string {
  const asks =
    kind === 'word'
      ? 'when it is used and when not; the words it gets mixed up with and the difference; the typical mistakes with the right form; fixed combinations; trouble with gender, plural or other forms; register; what it is literally.'
      : 'why the language does it this way; the exceptions; the typical mistakes with the right form; how it differs from its neighbour rules.';
  const keys = kind === 'word' ? '"use", "mixups", "mistakes", "combinations", "good" (good to know)' : '"use" (why), "mixups" (against neighbour rules), "mistakes", "combinations" (exceptions), "good" (good to know)';
  const versions = EXPLAINED[lang].map((code) => '"' + code + '" (explained in ' + NAMES[code] + ')').join(' and ');
  return [
    'You are an experienced teacher of ' + NAMES[lang] + '. You write the notes that you keep on one ' + (kind === 'word' ? 'word' : 'unit of a beginner course') + '.',
    'A small language model will answer beginners (A1 and A2) from your notes, so they hold what learners really ask: ' + asks,
    'Write only what you are certain of. Say "usually" where there are exceptions. An empty section is better than a doubtful one.',
    'Each item is one or two plain sentences that stand on their own and name the word they are about. Examples are in ' + NAMES[lang] + ' in double quotes, with their meaning.',
    '80 to 150 words in each version.',
    'Reply with JSON only, with ' + versions + '. Each version is an object of lists of strings with the keys ' + keys + '.',
  ].join('\n');
}

const CHECKER_RULES = [
  'You are a strict native-level expert. You check the notes of a language teacher, item by item.',
  'An item is wrong when any claim in it is false, stated more strictly than is true ("only", "never", "always" with exceptions), or an example that no native speaker would say.',
  'Reply with JSON only: {"wrong":[{"lang":"en","section":"use","index":0,"why":"at most 15 words"}]}. index counts from 0 in its list. An empty list when all is right.',
].join('\n');

const struckSchema = z.object({ wrong: strikes });

type Purse = ReturnType<typeof createPurse>;

async function writeNote(purse: Purse, { key, writer }: { key: string; writer: string }): Promise<Checked> {
  const subject = subjectOf(key);
  const text = await purse.chat({ model: writer, messages: [{ role: 'system', content: writerRules(subject) }, { role: 'user', content: subject.about }], max_tokens: 3000, reasoning: { effort: 'low' } });
  const versions = versionsSchema.parse(jsonIn(text));
  const content = 'Language: ' + NAMES[subject.lang] + '. About: ' + subject.about + '\nNotes: ' + JSON.stringify(versions);
  const verdict = await purse.chat({ model: CHECKER, messages: [{ role: 'system', content: CHECKER_RULES }, { role: 'user', content }], max_tokens: 3000, reasoning: { effort: 'low' } });
  const claims = [versions.en, versions.de].flatMap((version) => (version === undefined ? [] : SECTIONS.flatMap((section) => version[section]))).length;
  return { key, writer, versions, claims, struck: struckSchema.parse(jsonIn(verdict)).wrong };
}

/** Writes what is not written yet. A rerun pays only for what is missing. */
async function writeAll(purse: Purse, { path, jobs }: { path: string; jobs: readonly { key: string; writer: string }[] }): Promise<void> {
  const have = new Set(read(path, checkedSchema).map((note) => note.key + '|' + note.writer));
  await each(
    jobs.filter(({ key, writer }) => !have.has(key + '|' + writer)),
    async (job) => {
      const note = await writeNote(purse, job);
      appendFileSync(path, JSON.stringify(note) + '\n');
    },
  );
}

function report(notes: readonly Checked[]): string {
  const claims = notes.reduce((sum, note) => sum + note.claims, 0);
  const struck = notes.reduce((sum, note) => sum + note.struck.length, 0);
  const letters = notes.reduce((sum, note) => sum + JSON.stringify(note.versions).length, 0);
  return notes.length + ' notes, ' + claims + ' items, ' + struck + ' struck, ' + Math.round(letters / Math.max(1, notes.length)) + ' letters a note';
}

// ───────────────────────── the lines for the small model ─────────────────────────

const standing = (note: Checked, lang: 'en' | 'de'): Sections | null => {
  const version = note.versions[lang];
  if (version === undefined) return null;
  const isStruck = (section: (typeof SECTIONS)[number], index: number): boolean => note.struck.some((one) => one.lang === lang && one.section === section && one.index === index);
  const kept = SECTIONS.map((section) => [section, version[section].filter((_, index) => !isStruck(section, index))] as const);
  return sectionsSchema.parse(Object.fromEntries(kept));
};

function noteText(note: Checked, lang: 'en' | 'de'): string | null {
  const sections = standing(note, lang);
  if (sections === null) return null;
  const subject = subjectOf(note.key);
  const [, first = '', second = ''] = note.key.split(' ');
  const name = subject.kind === 'word' ? '"' + (lexicon.concept(second)?.words[subject.lang].lemma ?? second) + '"' : 'the rule "' + (unitsOf(subject.lang).find(({ id }) => id === first)?.title.en ?? first) + '"';
  const lines = SECTIONS.flatMap((section) => (sections[section].length === 0 ? [] : [HEADS[subject.kind][section] + ': ' + sections[section].join(' ')]));
  return lines.length === 0 ? null : ["Teacher's note on " + name + ':', ...lines].join('\n');
}

const NOTE_RULES = [
  "The teacher's notes in the facts are correct. Answer from them, in their words where they can.",
  'When the notes do not answer the question, say so in one sentence and give the nearest thing that a note says.',
];
/** The lines of the old prompt that the notes take the place of. */
const OLD_RULES = /^(?:The facts are correct\. Also answer|Do not invent a rule)/u;

function withNotes(line: z.infer<typeof lineSchema>, notes: readonly string[]) {
  if (notes.length === 0) return line;
  const system = line.system.split('\n').filter((rule) => !OLD_RULES.test(rule));
  system.splice(system.length - 1, 0, ...NOTE_RULES);
  const last = line.messages.at(-1);
  if (last === undefined) throw new Error('No question in ' + line.id);
  const content = last.content
    .split('\n')
    .filter((fact) => !fact.startsWith('Rule in it'))
    .join('\n')
    .replace('</facts>', () => notes.join('\n') + '\n</facts>');
  return { ...line, system: system.join('\n'), messages: [...line.messages.slice(0, -1), { role: last.role, content }] };
}

// ───────────────────────── steps ─────────────────────────

const coverSchema = z.object({ answers: z.enum(['yes', 'partly', 'no']) });

async function main(): Promise<void> {
  const [step, folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error('It needs a step and the folder of before.jsonl.');
  const own = join(folder, 'notes');
  mkdirSync(own, { recursive: true });
  const notesPath = join(own, 'teacher-notes.jsonl');
  const asks = read(join(own, 'asks.jsonl'), askSchema);
  const purse = createPurse(MOST_USD);

  if (step === 'compare') {
    const keys = wanted(asks).toSorted((a, b) => shuffled(a).localeCompare(shuffled(b))).slice(0, COMPARED);
    const path = join(own, 'compared.jsonl');
    await writeAll(purse, { path, jobs: keys.flatMap((key) => WRITERS.map((writer) => ({ key, writer }))) });
    for (const writer of WRITERS) console.log(writer + ': ' + report(read(path, checkedSchema).filter((note) => note.writer === writer)));
  }
  if (step === 'write') {
    // Sonnet: of ten notes each, the checker struck fewer of its items than of Opus (15 of 156 against 24 of 167).
    const writer = process.argv[4] ?? WRITERS[1];
    const keys = wanted(asks);
    console.log(keys.length + ' notes wanted');
    await writeAll(purse, { path: notesPath, jobs: keys.map((key) => ({ key, writer })) });
    console.log(report(read(notesPath, checkedSchema)));
  }
  if (step === 'lines') {
    const notes = new Map(read(notesPath, checkedSchema).map((note) => [note.key, note]));
    const lines = read(join(folder, 'before.jsonl'), lineSchema).map((line) => {
      const ask = asks.find(({ id }) => id === line.id);
      if (ask === undefined) throw new Error('No question ' + line.id);
      const texts = keysOf(ask).flatMap((key) => {
        const note = notes.get(key);
        const text = note === undefined ? null : noteText(note, ask.explainIn);
        return text === null ? [] : [text];
      });
      return withNotes(line, texts);
    });
    writeFileSync(join(folder, 'notes.jsonl'), lines.map((line) => JSON.stringify(line)).join('\n') + '\n');
    const sizes = lines.map((line) => line.system.length + (line.messages.at(-1)?.content.length ?? 0));
    console.log(lines.length + ' lines, longest ' + Math.max(...sizes) + ' letters, with a note ' + lines.filter((line) => line.messages.at(-1)?.content.includes("Teacher's note")).length);
  }
  if (step === 'cover') {
    const counts = { yes: 0, partly: 0, no: 0 };
    await each(read(join(folder, 'notes.jsonl'), lineSchema), async (line) => {
      const ask = asks.find(({ id }) => id === line.id);
      const content = 'On the screen: ' + ask?.asked + '\nQuestion: ' + (ask?.question ?? '(none: why was the typed answer wrong?)') + '\n' + (line.messages.at(-1)?.content.split('<question>')[0] ?? '');
      const system = "Do the teacher's notes in the facts answer the learner's question? Only the notes count. Reply with JSON only: {\"answers\":\"yes\"|\"partly\"|\"no\"}.";
      const text = await purse.chat({ model: CHECKER, messages: [{ role: 'system', content: system }, { role: 'user', content }], max_tokens: 800, reasoning: { effort: 'low' } });
      counts[coverSchema.parse(jsonIn(text)).answers] += 1;
    });
    console.log('a note answers: ' + JSON.stringify(counts));
  }
  console.log('dollars of this step ' + purse.spent().toFixed(3));
}

await main();
