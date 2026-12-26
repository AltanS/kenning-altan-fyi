/**
 * One static page for a fluent reader: no network, works from a file and on a phone, one output per screen.
 *
 *   read.ts --blind blind.json --lang de --out <folder>
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { must, parseFlags } from './args';
import { blindSchema, type Blind } from './blind';

export interface Screen {
  n: number;
  letter: 'A' | 'B';
  /** Only for a talk: which turn the judged partner line answers, from 0. */
  line?: number;
  help: string;
  given: string;
  output: string;
}

type Item = Blind['items'][number];
type Turn = Exclude<NonNullable<Item['A']>, string>[number];

/** A silent partner leaves only the learner's line in the dialogue. */
function spoken({ learner, partner }: Turn): string[] {
  return partner === null ? [`Learner: ${learner}`] : [`Learner: ${learner}`, `Partner: ${partner}`];
}

function screensOfContent(item: Item, letter: 'A' | 'B', help: string): Screen[] {
  const content = item[letter];
  const { n, given } = item;
  if (content === null || content === undefined) return [];
  if (Array.isArray(content)) {
    if (!(given instanceof Object)) throw new Error(`Item ${n} has turns and no card.`);
    const card = [`Role: ${given.role}`, 'Card:', ...given.facts.map((fact) => `- ${fact}`), ''];
    return content.flatMap((turn, line) => {
      if (turn.partner === null) return [];
      const before = content.slice(0, line).flatMap((earlier) => spoken(earlier));
      const dialogue = [`Partner: ${given.opening}`, ...before, `Learner: ${turn.learner}`];
      return [{ n, letter, line, help, given: [...card, ...dialogue].join('\n'), output: turn.partner }];
    });
  }
  if (given instanceof Object) throw new Error(`Item ${n} has a card and no turns.`);
  return [{ n, letter, help, given, output: content }];
}

/** A refused output has nothing to judge and gets no screen. */
export function screensOf(blind: Blind, lang: Lang): Screen[] {
  return blind.items
    .filter((item) => item.target === lang)
    .flatMap((item) => {
      const help = blind.instructions.features[item.feature] ?? '';
      return (['A', 'B'] as const).flatMap((letter) => screensOfContent(item, letter, help));
    });
}

/** JSON inside a script tag: without "<" no text can end the tag or open another. */
export function embed(json: string): string {
  return json.replace(/</g, '\\u003c');
}

export function readerPage(opts: { screens: readonly Screen[]; lang: Lang; id: string }): string {
  const data = embed(JSON.stringify({ screens: opts.screens, lang: opts.lang, store: `kenning-read-${opts.id}` }));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reading, ${opts.lang}</title>
<style>
body { font: 17px/1.45 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1rem; color: #111; background: #fff; }
pre { font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid #999; padding: .75rem; }
#output { border: 2px solid #111; font-size: 1.15rem; }
button { font: inherit; padding: .75rem 1rem; border: 1px solid #111; background: #fff; color: #111; }
button[aria-pressed="true"] { background: #111; color: #fff; }
.row { display: flex; flex-wrap: wrap; gap: .5rem; margin: .75rem 0; }
input, textarea { font: inherit; width: 100%; box-sizing: border-box; padding: .5rem; border: 1px solid #111; }
progress { width: 100%; }
p.help { color: #444; font-size: .95rem; }
</style>
</head>
<body>
<label>Your name<input id="reader" autocomplete="name"></label>
<p id="count"></p><progress id="bar" value="0"></progress>
<p class="help" id="help"></p>
<pre id="given"></pre>
<pre id="output"></pre>
<div class="row">
<button data-verdict="fine">1 fine</button>
<button data-verdict="misfit">2 does not fit</button>
<button data-verdict="wrong">3 wrong</button>
</div>
<label>Note<textarea id="note" rows="2"></textarea></label>
<div class="row"><button id="back">Back</button><button id="next">Next</button><button id="save">Save the file</button></div>
<script type="application/json" id="data">${data}</script>
<script>
const { screens, lang, store } = JSON.parse(document.getElementById('data').textContent);
const element = (id) => document.getElementById(id);
const kept = JSON.parse(localStorage.getItem(store) || '{"reader":"","at":0,"answers":{}}');
const keyOf = (screen) => [screen.n, screen.letter, screen.line ?? ''].join(':');
const keep = () => localStorage.setItem(store, JSON.stringify(kept));
function show() {
  const screen = screens[kept.at];
  if (!screen) { element('given').textContent = 'No outputs for this language.'; return; }
  const answer = kept.answers[keyOf(screen)];
  element('help').textContent = screen.help;
  element('given').textContent = screen.given;
  element('output').textContent = screen.output;
  element('note').value = answer?.note ?? '';
  const done = screens.filter((other) => kept.answers[keyOf(other)]?.verdict).length;
  element('count').textContent = (kept.at + 1) + ' of ' + screens.length + ', ' + done + ' judged';
  element('bar').max = screens.length;
  element('bar').value = done;
  for (const button of document.querySelectorAll('[data-verdict]')) button.setAttribute('aria-pressed', String(button.dataset.verdict === answer?.verdict));
}
function move(step) { kept.at = Math.min(screens.length - 1, Math.max(0, kept.at + step)); keep(); show(); window.scrollTo(0, 0); }
function judge(verdict) {
  const screen = screens[kept.at];
  if (!screen) return;
  kept.answers[keyOf(screen)] = { verdict, note: element('note').value };
  move(1);
}
element('note').addEventListener('input', () => {
  const answer = screens[kept.at] && kept.answers[keyOf(screens[kept.at])];
  const screen = screens[kept.at];
  if (!screen) return;
  kept.answers[keyOf(screen)] = { verdict: answer?.verdict ?? null, note: element('note').value };
  keep();
});
element('reader').value = kept.reader;
element('reader').addEventListener('input', () => { kept.reader = element('reader').value; keep(); });
for (const button of document.querySelectorAll('[data-verdict]')) button.addEventListener('click', () => judge(button.dataset.verdict));
element('back').addEventListener('click', () => move(-1));
element('next').addEventListener('click', () => move(1));
document.addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea')) return;
  const verdict = { 1: 'fine', 2: 'misfit', 3: 'wrong' }[event.key];
  if (verdict) judge(verdict);
});
element('save').addEventListener('click', () => {
  if (!kept.reader.trim()) { alert('Write your name first.'); return; }
  const answers = screens.flatMap((screen) => {
    const answer = kept.answers[keyOf(screen)];
    if (!answer?.verdict) return [];
    const { n, letter, line } = screen;
    return [{ n, letter, line, verdict: answer.verdict, note: answer.note }];
  });
  const file = { reader: kept.reader.trim(), readAt: new Date().toISOString().slice(0, 10), lang, answers };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }));
  link.download = 'reader-' + lang + '.json';
  link.click();
  URL.revokeObjectURL(link.href);
});
show();
</script>
</body>
</html>
`;
}

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['blind', 'lang', 'out']);
  const text = readFileSync(must(flags, 'blind'), 'utf8');
  const lang = z.enum(LANGS).parse(must(flags, 'lang'));
  const out = must(flags, 'out');
  const screens = screensOf(blindSchema.parse(JSON.parse(text)), lang);
  // Another blind file has other numbers, so its answers are kept apart.
  const id = createHash('sha256').update(text).update(lang).digest('hex').slice(0, 16);
  mkdirSync(out, { recursive: true });
  const path = join(out, `read-${lang}.html`);
  writeFileSync(path, readerPage({ screens, lang, id }));
  console.log(`${screens.length} screens in ${path}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));
