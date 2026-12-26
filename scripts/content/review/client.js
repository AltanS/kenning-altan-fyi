// The marks of the review page. They are kept in this browser only.
const storeKey = 'kenning-review-' + document.body.dataset.lang;
const blocks = [...document.querySelectorAll('article[data-key]')];
const marks = JSON.parse(localStorage.getItem(storeKey) ?? '{}');

// A mark made on an older text of the block does not count for this one.
function markOf(block) {
  const mark = marks[block.dataset.key];
  return mark && mark.version === block.dataset.version ? mark : { state: '', note: '' };
}

function show(block) {
  const { state } = markOf(block);
  block.dataset.state = state;
  for (const button of block.querySelectorAll('button[data-mark]')) button.setAttribute('aria-pressed', String(button.dataset.mark === state));
}

function count() {
  const done = blocks.filter((block) => markOf(block).state !== '').length;
  document.getElementById('progress').textContent = done + ' of ' + blocks.length + ' marked';
  for (const section of document.querySelectorAll('details')) {
    const inside = [...section.querySelectorAll('article[data-key]')];
    section.querySelector('.count').textContent = inside.filter((block) => markOf(block).state !== '').length + '/' + inside.length;
  }
}

function keep(block, change) {
  marks[block.dataset.key] = { ...markOf(block), ...change, version: block.dataset.version };
  localStorage.setItem(storeKey, JSON.stringify(marks));
  show(block);
  count();
}

for (const block of blocks) {
  block.querySelector('textarea').value = markOf(block).note;
  block.querySelector('textarea').addEventListener('input', (event) => keep(block, { note: event.target.value }));
  for (const button of block.querySelectorAll('button[data-mark]')) {
    button.addEventListener('click', () => keep(block, { state: markOf(block).state === button.dataset.mark ? '' : button.dataset.mark }));
  }
  show(block);
}
count();

function resultText() {
  const of = (state) => blocks.filter((block) => markOf(block).state === state);
  const line = (block) => block.dataset.key + (markOf(block).note.trim() === '' ? '' : ': ' + markOf(block).note.trim());
  const noted = of('').filter((block) => markOf(block).note.trim() !== '');
  return [
    'Review ' + document.body.dataset.lang,
    'NOT RIGHT (' + of('not right').length + ')',
    ...of('not right').map(line),
    'NOTES WITHOUT A MARK (' + noted.length + ')',
    ...noted.map(line),
    'FINE (' + of('fine').length + ')',
    ...of('fine').map(line),
    'NOT MARKED: ' + of('').length,
  ].join('\n');
}

// The page may be opened over plain http, where the clipboard API does not exist. So the text is also shown.
document.getElementById('copy').addEventListener('click', async (event) => {
  const field = document.getElementById('result');
  field.hidden = false;
  field.value = resultText();
  // Phones need the focus and an explicit range: select() alone leaves a read only field unselected on some.
  field.focus();
  field.setSelectionRange(0, field.value.length);
  let isCopied = document.execCommand('copy');
  if (!isCopied && navigator.clipboard) isCopied = await navigator.clipboard.writeText(field.value).then(() => true, () => false);
  event.target.textContent = isCopied ? 'Copied' : 'Select the text below and copy it';
  if (!isCopied) field.scrollIntoView();
});
