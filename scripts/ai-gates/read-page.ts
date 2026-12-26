/**
 * The HTML of the reading page (read.ts): one file with no network, in three views, start, reading and end. All texts
 * reach the DOM through textContent. Nothing on it says which model or run made an output.
 */
import { NAMES } from './judge';
import type { Screen, Selection } from './read';

const PARTS_INTRO = [
  'A small model that runs on the device matched the parts of a sentence with the parts of its translation. Give one verdict for all lines together, the worst line decides.',
  'Fine: every line is right. Words of the sentence that stand in no line are no fault.',
  'Odd: the lines are right, but a word that belongs to a part is missing or stands in another line.',
  'Wrong: the two sides of a line do not mean the same in this sentence.',
  'If you doubt between two verdicts, take the worse one. A short note helps for every odd and every wrong. Your verdicts stay in this browser until you save the file.',
];

const STYLE = `
html { scroll-padding-bottom: 6rem; }
body { font: 17px/1.45 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1rem; color: #111; background: #fff; overflow-wrap: anywhere; }
[hidden] { display: none !important; }
h1 { font-size: 1.4rem; }
pre { font: inherit; white-space: pre-wrap; border: 1px solid #999; padding: .75rem; }
button, input, textarea { font: inherit; color: #111; background: #fff; border: 1px solid #111; border-radius: 0; box-sizing: border-box; min-height: 44px; }
button { padding: .5rem 1rem; }
button:disabled { color: #767676; border-color: #767676; }
button[aria-pressed="true"] { background: #111; color: #fff; }
button.link { border: 0; padding: 0; text-decoration: underline; }
input, textarea { width: 100%; padding: .5rem; }
textarea { scroll-margin-bottom: 6rem; }
progress { appearance: none; width: 100%; height: 8px; border: 1px solid #111; background: #fff; }
progress::-webkit-progress-bar { background: #fff; }
progress::-webkit-progress-value { background: #111; }
progress::-moz-progress-bar { background: #111; }
.row { display: flex; flex-wrap: wrap; gap: .5rem; margin: .75rem 0; }
.sentence { font-size: 1.5rem; margin: .75rem 0 .25rem; }
ol { list-style: none; padding: 0; }
li { padding: .75rem 0; border-top: 1px solid #ccc; }
li:first-child { border-top: 0; }
li p { margin: 0; }
.words { font: bold 1.1rem ui-monospace, monospace; }
#read { display: flex; flex-direction: column; min-height: calc(100vh - 2rem); min-height: calc(100dvh - 2rem); }
#read > .link { align-self: flex-start; }
.verdicts { margin-top: auto; position: sticky; bottom: 0; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: .5rem; padding: .75rem 0; background: #fff; border-top: 1px solid #111; }
`;

const BODY = `
<main id="start">
<h1 id="title"></h1>
<p id="unkept" hidden>This browser does not keep your verdicts. Do not close the page before you save the file.</p>
<div id="intro"></div>
<p><label>Your name<input id="reader" autocomplete="name"></label></p>
<button id="go">Start</button>
</main>
<main id="read" hidden>
<p id="count"></p><progress id="bar" value="0"></progress>
<button id="toEnd" class="link">To the end</button>
<div id="matched">
<p class="sentence" id="sentence"></p>
<p id="translation"></p>
<ol id="parts" aria-label="Parts"></ol>
</div>
<div id="plain">
<pre id="given"></pre>
<pre id="output"></pre>
</div>
<p><label>Note<textarea id="note" rows="2"></textarea></label></p>
<div class="row"><button id="back">Back</button><button id="next">Next</button></div>
<div class="verdicts">
<button data-verdict="fine">Fine</button>
<button data-verdict="odd">Odd</button>
<button data-verdict="wrong">Wrong</button>
</div>
</main>
<main id="end" hidden>
<h1>End</h1>
<p id="totals"></p>
<p id="partial" hidden>The file does not count until all are judged.</p>
<div class="row"><button id="open">Go to the next open one</button><button id="save">Save verdicts</button></div>
<p>Send this file back. It has your name, your verdicts and your notes.</p>
</main>
`;

const SCRIPT = `
const data = JSON.parse(document.getElementById('data').textContent);
const { screens, lang, source } = data;
const element = (id) => document.getElementById(id);
const buttons = document.querySelectorAll('[data-verdict]');
let kept = { reader: '', at: 0, answers: {} };
let view = 'start';
function keep() {
  try { localStorage.setItem(data.store, JSON.stringify(kept)); }
  catch { element('unkept').hidden = false; }
}
try { kept = JSON.parse(localStorage.getItem(data.store)) || kept; }
catch { element('unkept').hidden = false; }
keep();
const keyOf = ({ places: [first] }) => [first.n, first.letter, first.line ?? ''].join(':');
const answerOf = (screen) => kept.answers[keyOf(screen)];
const verdictOf = (screen) => answerOf(screen)?.verdict;
const countOf = (verdict) => screens.filter((screen) => verdictOf(screen) === verdict).length;
const judged = () => screens.filter(verdictOf).length;
function textElement(tag, text, language, name) {
  const made = document.createElement(tag);
  made.textContent = text;
  made.lang = language;
  made.className = name;
  return made;
}
function row([words, meaning]) {
  const item = document.createElement('li');
  item.append(textElement('p', words, lang, 'words'), textElement('p', meaning, source, ''));
  return item;
}
function showScreen() {
  const screen = screens[kept.at];
  const { matched } = screen;
  element('matched').hidden = !matched;
  element('plain').hidden = Boolean(matched);
  element('sentence').textContent = matched?.text ?? '';
  element('translation').textContent = matched?.translation ?? '';
  element('parts').replaceChildren(...(matched?.parts ?? []).map(row));
  element('given').textContent = matched ? '' : screen.given;
  element('output').textContent = matched ? '' : screen.output;
  element('note').value = answerOf(screen)?.note ?? '';
  element('count').textContent = (kept.at + 1) + ' of ' + screens.length + ', ' + judged() + ' judged';
  element('bar').max = screens.length;
  element('bar').value = judged();
  element('back').disabled = kept.at === 0;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.verdict === verdictOf(screen)));
}
function showEnd() {
  const open = screens.length - judged();
  element('totals').textContent = countOf('fine') + ' fine, ' + countOf('odd') + ' odd, ' + countOf('wrong') + ' wrong, ' + open + ' still open';
  element('partial').hidden = open === 0;
  element('open').hidden = open === 0;
}
function go(next) {
  view = next;
  for (const name of ['start', 'read', 'end']) element(name).hidden = name !== view;
  if (view === 'read') showScreen();
  if (view === 'end') showEnd();
  window.scrollTo(0, 0);
}
function goTo(at) {
  if (at >= screens.length) return go('end');
  kept.at = Math.max(0, at);
  keep();
  go('read');
}
function judge(verdict) {
  kept.answers[keyOf(screens[kept.at])] = { verdict, note: element('note').value };
  keep();
  goTo(kept.at + 1);
}
function nextOpen() {
  const order = screens.map((_, step) => (kept.at + 1 + step) % screens.length);
  goTo(order.find((at) => !verdictOf(screens[at])) ?? screens.length);
}
function localDate() {
  const now = new Date();
  const two = (value) => String(value).padStart(2, '0');
  return [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
}
function save() {
  const answers = screens.filter(verdictOf).flatMap((screen) => {
    const { verdict, note } = answerOf(screen);
    return screen.places.map((place) => ({ ...place, verdict, note }));
  });
  const file = { reader: kept.reader.trim(), readAt: localDate(), feature: data.feature, lang, source, answers };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }));
  link.download = 'verdicts-' + data.name + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
element('title').textContent = data.title;
element('intro').replaceChildren(...data.intro.map((text) => textElement('p', text, 'en', '')));
element('sentence').lang = lang;
element('translation').lang = source ?? 'en';
element('output').lang = lang;
element('reader').value = kept.reader;
element('go').textContent = judged() > 0 ? 'Go on' : 'Start';
element('go').disabled = !kept.reader.trim();
element('reader').addEventListener('input', () => {
  kept.reader = element('reader').value;
  element('go').disabled = !kept.reader.trim();
  keep();
});
element('note').addEventListener('input', () => {
  const screen = screens[kept.at];
  kept.answers[keyOf(screen)] = { verdict: verdictOf(screen) ?? null, note: element('note').value };
  keep();
});
element('go').addEventListener('click', () => { if (kept.reader.trim()) goTo(Math.min(kept.at, screens.length - 1)); });
for (const button of buttons) button.addEventListener('click', () => judge(button.dataset.verdict));
element('back').addEventListener('click', () => goTo(kept.at - 1));
element('next').addEventListener('click', () => goTo(kept.at + 1));
element('toEnd').addEventListener('click', () => go('end'));
element('open').addEventListener('click', nextOpen);
element('save').addEventListener('click', save);
document.addEventListener('keydown', (event) => {
  if (view !== 'read' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.matches('input, textarea')) return;
  if (event.key === 'ArrowLeft') return goTo(kept.at - 1);
  if (event.key === 'ArrowRight') return goTo(kept.at + 1);
  const verdict = { 1: 'fine', 2: 'odd', 3: 'wrong' }[event.key];
  if (verdict && !event.repeat) judge(verdict);
});
`;

/** JSON inside a script tag: without "<" no text can end the tag or open another. */
export function embed(json: string): string {
  return json.replace(/</g, '\\u003c');
}

export interface PageInput extends Selection {
  screens: readonly Screen[];
  /** "parts-de-from-en" */
  name: string;
  /** Keeps the verdicts of one set of blind files apart from those of another. */
  id: string;
  /** What to judge, from the blind export. explain-sentence has a longer text of its own. */
  help: string;
}

export function readerPage({ screens, feature, lang, source, name, id, help }: PageInput): string {
  const pair = source === null ? NAMES[lang] : `${NAMES[lang]} with ${NAMES[source]}`;
  const title = `Read: ${pair}`;
  const intro = feature === 'explain-sentence' ? PARTS_INTRO : [help];
  const store = `kenning-read-${id}`;
  const data = embed(JSON.stringify({ screens, feature, lang, source, name, title, intro, store }));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>${BODY}<script type="application/json" id="data">${data}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
