/** The blind solve through files: what a solver sees, what is refused, and when a record stops counting. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { z } from 'zod';

import type { ExerciseItem, Unit } from '../../../app/lib/tutor/types.ts';
import { exportTasks } from '../../../scripts/content/blind/export.ts';
import { importAnswers, refusedAnswers, writeRecords } from '../../../scripts/content/blind/import.ts';
import { expand } from '../../../scripts/content/engine.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { markSolved } from '../../../scripts/content/results.ts';
import { runChecks } from '../../../scripts/content/run.ts';
import { NO_TOOLS, readUnit, writeTree } from './harness.ts';

const unit = readUnit('tr');
const keyOf = (item: ExerciseItem): string => expand(item.accepted[0] ?? '', 'tr')[0] ?? '';

const taskFileSchema = z.object({ courseLanguage: z.string(), exercises: z.array(z.looseObject({ id: z.string(), meaningLanguage: z.string(), meaning: z.string() })) });

function answersFolder(out: string, name: string, answer: (item: ExerciseItem) => string[]): string {
  const folder = join(out, name);
  mkdirSync(folder);
  writeFileSync(join(folder, 'answers.json'), `\`\`\`json\n${JSON.stringify(unit.items.map((item) => ({ id: item.id, answers: answer(item) })))}\n\`\`\``);
  return folder;
}

function solveBy(content: string, out: string, solver: string, answer: (item: ExerciseItem) => string[] = (item) => [keyOf(item)]): void {
  const imported = importAnswers(loadCorpus(content), answersFolder(out, solver.replace('/', '-'), answer), solver);
  writeRecords(imported);
}

async function solved(content: string): Promise<boolean> {
  return (await runChecks(loadCorpus(content), NO_TOOLS)).solved.has(unit.id);
}

interface Exported {
  content: string;
  out: string;
}

const beforeSchema = z.object({ exercises: z.array(z.object({ id: z.string(), before: z.string().optional() })) });

function exported(): Exported {
  const content = writeTree(unit);
  const out = join(mkdtempSync(join(tmpdir(), 'kenning-blind-')), 'out');
  exportTasks(loadCorpus(content), { out });
  return { content, out };
}

describe('the export', () => {
  it('holds no key, no wrong answer and no tag, and one meaning per exercise in turn', () => {
    const { out } = exported();
    const names = readdirSync(out).filter((name) => name.startsWith('tasks-'));
    assert.deepEqual(names, ['tasks-tr-001.json']);
    const text = readFileSync(join(out, 'tasks-tr-001.json'), 'utf8');
    assert.doesNotMatch(text, /accepted|wrong|"tag"|tr\.case|options/u);
    const { exercises } = taskFileSchema.parse(JSON.parse(text));
    assert.equal(exercises.length, unit.items.length);
    assert.deepEqual(exercises.slice(0, 4).map((task) => task.meaningLanguage), ['en', 'de', 'es', 'en']);
    assert.match(readFileSync(join(out, 'INSTRUCTION.md'), 'utf8'), /up to 3 answers/u);
  });
});

describe('the export of a scene', () => {
  it('gives each task the line the partner said before it, and a unit item none', () => {
    const task = unit.items.find((item) => item.type === 'gap');
    assert.ok(task);
    const scene = {
      schema: 1, id: 'tr.scene.test', lang: 'tr', level: 'A1', after: unit.id,
      title: { en: 'x', de: 'x' }, setting: { en: 'x', de: 'x' },
      partner: { name: 'Ali', who: { en: 'x', de: 'x' }, address: 'sen' },
      goals: ['1', '2', '3'].map((id) => ({ id, say: { en: 'x', de: 'x' }, phrases: ['x'], model: 'x', gloss: task.gloss })),
      turns: ['1', '2', '3', '4', '5'].map((id) => ({ id, partner: `Soru ${id}?`, gloss: task.gloss, task: { ...task, id: `tr.scene.test.${id}` } })),
    };
    const content = writeTree(unit, { 'scene.json': JSON.stringify(scene) });
    const out = join(mkdtempSync(join(tmpdir(), 'kenning-blind-')), 'out');
    exportTasks(loadCorpus(content), { out });
    const { exercises } = beforeSchema.parse(JSON.parse(readFileSync(join(out, 'tasks-tr-001.json'), 'utf8')));
    assert.equal(exercises.find((entry) => entry.id === 'tr.scene.test.2')?.before, 'Soru 2?');
    assert.equal(exercises.find((entry) => entry.id === task.id)?.before, undefined);
  });
});

describe('the record', () => {
  it('counts only once two families solved every item', async () => {
    const { content, out } = exported();
    solveBy(content, out, 'claude/one');
    assert.equal(await solved(content), false);
    solveBy(content, out, 'claude/two');
    assert.equal(await solved(content), false, 'two models of one family');
    solveBy(content, out, 'google/gemma');
    assert.equal(await solved(content), true);
  });

  it('waits for a decision on each refused answer', async () => {
    const { content, out } = exported();
    const form = unit.items.find((item) => item.type === 'form');
    assert.ok(form);
    solveBy(content, out, 'claude/one');
    solveBy(content, out, 'google/gemma', (item) => (item.id === form.id ? [keyOf(item), 'yanlış'] : [keyOf(item)]));
    assert.equal(await solved(content), false);
    writeFileSync(join(content, `${unit.id}.decisions.json`), JSON.stringify([{ item: form.id, answer: 'Yanlış', reason: 'not a form of the word' }]));
    assert.equal(await solved(content), true);
  });

  it('holds after a better wording of why, because no solver sees that sentence', async () => {
    const { content, out } = exported();
    solveBy(content, out, 'claude/one');
    solveBy(content, out, 'google/gemma');
    const file = join(content, `${unit.id}.json`);
    const written: Unit = JSON.parse(readFileSync(file, 'utf8'));
    const [first] = written.items;
    assert.ok(first);
    first.why = { en: 'Another sentence.', de: 'Ein anderer Satz.' };
    writeFileSync(file, JSON.stringify(written));
    assert.equal(await solved(content), true);
  });

  it('is stale after an edit of an item, and an edit before the import is not recorded', async () => {
    const { content, out } = exported();
    solveBy(content, out, 'claude/one');
    solveBy(content, out, 'google/gemma');
    const corpus = loadCorpus(content);
    markSolved(corpus, (await runChecks(corpus, NO_TOOLS)).solved);
    const file = join(content, `${unit.id}.json`);
    const written: Unit = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok(written.checks.includes('blind2'));
    const [first] = written.items;
    assert.ok(first);
    first.gloss.en = 'Another meaning.';
    writeFileSync(file, JSON.stringify(written));
    assert.equal(await solved(content), false, 'the file still says blind2');
    const outcome = (await runChecks(loadCorpus(content), NO_TOOLS)).outcomes.find((entry) => entry.check === 'blind2');
    assert.ok(outcome?.status === 'not-run' && outcome.reason.includes('1 items changed'));
    assert.deepEqual(importAnswers(loadCorpus(content), join(out, 'claude-one'), 'claude/one').changed, [first.id]);
    const again = join(out, '..', 'again');
    assert.deepEqual([...exportTasks(loadCorpus(content), { out: again }).values()], [1]);
  });
});

describe('a choose item, solved without its options', () => {
  const item: ExerciseItem = { id: 'x', type: 'choose', gloss: { en: 'I drink water.' }, sentence: '___ içiyorum.', accepted: ['Su'], wrong: [{ answer: 'Suyu', tag: 't' }] };
  const refused = (answers: string[]) => refusedAnswers({ item, answers, lang: 'tr', knownForms: new Set() });

  it('counts a wrong option taken for right and a key never found, not free answers', () => {
    assert.deepEqual(refused(['su', 'çay']), []);
    assert.deepEqual(refused(['su', 'suyu']), ['suyu']);
    assert.deepEqual(refused(['çay']), ['çay']);
  });
});
