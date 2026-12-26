/**
 * One page per language, and one for the phrasebook, for a person who reads it: every sentence, every meaning, every accepted and
 * named wrong answer, and a mark per item that stays on the device. One HTML file, no server.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LANGS, plain, type Both, type Gloss, type Lang } from '#app/lib/lang';
import type { Phrase } from '#app/lib/dictionary/contracts';
import type { ErrorTag, ExerciseItem, Scene, Unit } from '#app/lib/tutor/types';
import { expand } from '../engine';
import { keysOf, rightSentences } from '../items';
import type { Corpus } from '../load';

const NAMES = { en: 'English', de: 'German', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

function esc(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** "{ich bin}" marks words of the course language inside an explanation. */
const inked = (text: string): string => esc(text).replaceAll(/\{([^{}]*)\}/gu, '<i>$1</i>');
const both = (text: Both): string => `<p>${inked(text.en)}</p><p class="de">${inked(text.de)}</p>`;

function glosses(gloss: Gloss): string {
  const rows = LANGS.flatMap((lang) => (gloss[lang] === undefined ? [] : [`<li><b>${lang}</b> ${esc(gloss[lang])}</li>`]));
  return `<ul class="gloss">${rows.join('')}</ul>`;
}

/** The thing that gets a mark. The key names it in the copied result. A changed text drops the old mark. */
function block({ key, body }: { key: string; body: string }): string {
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  return `<article data-key="${esc(key)}" data-version="${esc(version)}">${body}
<div class="mark"><button type="button" data-mark="fine">fine</button><button type="button" data-mark="not right">not right</button></div>
<textarea rows="2" aria-label="Note for ${esc(key)}" placeholder="note"></textarea></article>`;
}

function task(item: ExerciseItem): string {
  if (item.type === 'gap' || item.type === 'choose') return `${item.sentence}${item.cue === undefined ? '' : ` (${item.cue})`}`;
  if (item.type === 'form') return `${item.lemma}, form ${item.slot}`;
  if (item.type === 'order') return `Put in order: ${item.tokens.join(' / ')}`;
  return 'Translate the meaning.';
}

interface ItemContext {
  lang: Lang;
  tags: ReadonlyMap<string, ErrorTag>;
}

function itemBlock(item: ExerciseItem, { lang, tags }: ItemContext): string {
  const right = item.type === 'gap' || item.type === 'choose' ? rightSentences(item, lang) : [];
  const wrong = item.wrong.map((entry) => {
    const say = tags.get(entry.tag)?.say;
    const message = say === undefined ? esc(entry.tag) : `${esc(say.en)} <span class="de">${esc(say.de)}</span>`;
    return `<li><s>${esc(expand(entry.answer, lang).join(' | '))}</s> <small>${message}</small></li>`;
  });
  const body = [
    `<h4>${esc(item.id)} <small>${item.type}</small></h4>`,
    `<p class="task">${esc(task(item))}</p>`,
    right.length === 0 ? '' : `<p class="right">${right.map(esc).join('<br>')}</p>`,
    glosses(item.gloss),
    `<p class="label">Accepted</p><ul>${keysOf(item, lang).map((key) => `<li>${esc(key)}</li>`).join('')}</ul>`,
    wrong.length === 0 ? '' : `<p class="label">${item.type === 'choose' ? 'Other options' : 'Named wrong answers'}</p><ul>${wrong.join('')}</ul>`,
    item.why === undefined ? '' : both(item.why),
  ].join('');
  return block({ key: item.id, body });
}

function ruleBlock(unit: Unit, ownTags: readonly ErrorTag[]): string {
  const { rule } = unit;
  const row = (cells: readonly string[], cell: 'td' | 'th'): string => `<tr>${cells.map((text) => `<${cell}>${esc(text)}</${cell}>`).join('')}</tr>`;
  const table = rule.table === undefined ? '' : `<table>${row(rule.table.head.map((head) => head.en), 'th')}${rule.table.rows.map((cells) => row(cells.map(plain), 'td')).join('')}</table>`;
  const examples = rule.examples.map((example) => `<p class="right">${esc(plain(example.target))}</p>${glosses(example.gloss)}`).join('');
  const contrast = LANGS.flatMap((lang) => {
    const note = rule.contrast[lang];
    return note === undefined ? [] : [`<p class="label">For speakers of ${NAMES[lang]}</p>${both(note)}`];
  });
  const mix = (rule.mix ?? []).map((side) => `<p class="right">${esc(plain(side.target))}</p>${glosses(side.gloss)}${both(side.says)}`).join('');
  const messages = ownTags.map((tag) => `<p class="label">${esc(tag.id)}</p>${both(tag.say)}`).join('');
  const body = [`<h4>Rule card</h4>`, both(rule.short), both(rule.body), table, examples, mix, contrast.join(''), messages].join('');
  return block({ key: `${unit.id} rule`, body });
}

function section(title: string, blocks: readonly string[]): string {
  return `<details><summary>${esc(title)} <span class="count"></span></summary>${blocks.join('')}</details>`;
}

function sceneSection(scene: Scene, context: ItemContext): string {
  const { talk, partner } = scene;
  const card = talk === undefined ? [] : [
    ['role', talk.role], ...talk.facts.map((fact) => ['fact', fact]), ...(talk.knows ?? []).map((fact) => ['also knows', fact]), ['opening', talk.opening],
    ...talk.lines.map((line) => ['line', line]), ['total', talk.total ?? ''], ['unknown', talk.unknown], ['close', talk.close],
  ].filter(([, text]) => text !== '').map(([field = '', text = '']) => `<li><b>${field}</b> ${esc(text)}</li>`);
  const settled = (talk?.matters ?? []).flatMap((matter) => matter.answers.map((answer) => {
    const said = [answer.say, answer.price].filter((text) => text !== undefined).map(esc).join(' ');
    return `<li><b>${esc(matter.id)}: ${esc(answer.id)}</b> the learner says ${answer.phrases.map(esc).join(' | ')}${said === '' ? '' : `, the partner says: ${said}`}</li>`;
  }));
  const head = [
    `<h4>The scene</h4>${both(scene.setting)}<p>Partner: ${esc(partner.name)}, ${esc(partner.who.en)}, says "${partner.address}".</p>`,
    ...scene.goals.map((goal) => `<p class="label">Goal: ${esc(goal.say.en)}</p><p class="right">${esc(plain(goal.model))}</p>${glosses(goal.gloss)}<p><small>${goal.phrases.map(esc).join(' | ')}</small></p>`),
    card.length === 0 ? '' : `<p class="label">Talk card</p><ul>${card.join('')}</ul>`,
    settled.length === 0 ? '' : `<p class="label">What can be settled</p><ul>${settled.join('')}</ul>`,
  ].join('');
  const turns = scene.turns.flatMap((turn) => [
    block({ key: `${scene.id} turn ${turn.id}`, body: `<h4>${esc(partner.name)} says</h4><p class="right">${esc(turn.partner)}</p>${glosses(turn.gloss)}` }),
    itemBlock(turn.task, context),
  ]);
  return section(`Scene: ${scene.title.en}`, [block({ key: scene.id, body: head }), ...turns]);
}

export interface ReviewOptions {
  lang: Lang;
  /** The author's open questions, as written. */
  questions: string | null;
}

function asset(name: string): string {
  return readFileSync(join(import.meta.dirname, name), 'utf8');
}

export function reviewPage(corpus: Corpus, { lang, questions }: ReviewOptions): string {
  const tags = corpus.tags.get(lang) ?? [];
  const context: ItemContext = { lang, tags: new Map(tags.map((tag) => [tag.id, tag])) };
  const units = corpus.units.map((loaded) => loaded.value).filter((unit) => unit.lang === lang).toSorted((a, b) => a.order - b.order);
  const scenes = corpus.scenes.map((loaded) => loaded.value).filter((scene) => scene.lang === lang).toSorted((a, b) => (a.id < b.id ? -1 : 1));
  if (units.length === 0 && scenes.length === 0) throw new Error(`there is nothing in ${NAMES[lang]} to review`);
  const asked = questions === null ? [] : [section('Open questions of the author', [block({ key: 'open questions', body: `<pre>${esc(questions)}</pre>` })])];
  const sections = [
    ...asked,
    ...units.map((unit) => section(`${unit.id} ${unit.title.en}`, [ruleBlock(unit, tags.filter((tag) => tag.unit === unit.id)), ...unit.items.map((item) => itemBlock(item, context))])),
    ...scenes.map((scene) => sceneSection(scene, context)),
  ];
  return htmlPage({
    key: lang,
    title: `Review ${NAMES[lang]}`,
    intro: 'Open a part. Read each block: the sentence, the meanings, what is accepted. Mark it fine or not right, and say why in the note.',
    sections,
  });
}

/** One phrase in four columns, so that the reader compares the languages line by line. */
function phraseBlock(phrase: Phrase): string {
  const columns = LANGS.map((lang) => {
    const shown = phrase.texts[lang].map((entry) => `<p class="right" lang="${lang}">${esc(entry.text)}${entry.register === undefined ? '' : ` <small>${entry.register}</small>`}</p>`);
    const also = (phrase.also?.[lang] ?? []).map((text) => `<li lang="${lang}">${esc(text)}</li>`);
    return `<div><p class="label">${NAMES[lang]}</p>${shown.join('')}${also.length === 0 ? '' : `<p class="label">also typed</p><ul>${also.join('')}</ul>`}</div>`;
  });
  return block({ key: phrase.id, body: `<h4>${esc(phrase.id)}</h4><div class="languages">${columns.join('')}</div>` });
}

export function phraseReviewPage(corpus: Corpus): string {
  const phrases = corpus.phrases.flatMap((list) => list.value);
  if (phrases.length === 0) throw new Error('there are no phrases to review');
  const topics = [...new Set(phrases.map((phrase) => phrase.topic))].toSorted();
  return htmlPage({
    key: 'phrases',
    title: 'Review phrases',
    intro: 'Open a topic. Each block is one phrase in four languages. Mark it fine or not right, and say in the note which language is wrong.',
    sections: topics.map((topic) => section(topic, phrases.filter((phrase) => phrase.topic === topic).map(phraseBlock))),
  });
}

interface Page {
  /** Names the marks in the browser and in the copied result. */
  key: string;
  title: string;
  intro: string;
  sections: readonly string[];
}

function htmlPage({ key, title, intro, sections }: Page): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${asset('page.css')}</style>
</head>
<body data-lang="${key}">
<header><h1>${title}</h1><p id="progress"></p><button type="button" id="copy">Copy result</button></header>
<main>
<p>${intro} Your marks stay on this device. When you stop, press "Copy result" and send the text.</p>
${sections.join('\n')}
<textarea id="result" rows="10" aria-label="Result" hidden readonly></textarea>
</main>
<script>${asset('client.js')}</script>
</body>
</html>
`;
}
