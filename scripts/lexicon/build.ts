/**
 * Builds content/lexicon/concepts/<topic>.json from the inventory and the entries, and checks them.
 *
 *   node --import tsx scripts/lexicon/build.ts           writes the files
 *   node --import tsx scripts/lexicon/build.ts --check   writes nothing, fails when a file is out of date
 *   add --stacked or --words for a list that an author reads through
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConcepts, checkCoverage, checkInventory, stackedForms } from './check.ts';
import { buildConcept } from './concept.ts';
import { renderTopic } from './render.ts';
import { LEXICON_DIR, readEntries, readInventory, readKnownWords, TOPICS } from './source.ts';
import { unknownWords } from './vocabulary.ts';

/** The bands whose entries must be complete. Add a band here when its author is done. */
const COMPLETE_BANDS = [1, 2];

const isCheck = process.argv.includes('--check');
const rows = readInventory();
const entries = readEntries();
const byId = new Map(entries.map((entry) => [entry.id, entry]));

const problems = [...checkInventory(rows), ...checkCoverage(rows, entries, COMPLETE_BANDS)];
const concepts = rows.flatMap((row) => {
  const entry = byId.get(row.id);
  return entry === undefined ? [] : [buildConcept(row, entry)];
});
problems.push(...checkConcepts(concepts));

const folder = join(LEXICON_DIR, 'concepts');
mkdirSync(folder, { recursive: true });
for (const topic of TOPICS) {
  const inTopic = concepts.filter((concept) => concept.topic === topic);
  const path = join(folder, topic + '.json');
  const text = renderTopic(inTopic);
  if (isCheck && (!existsSync(path) || readFileSync(path, 'utf8') !== text)) problems.push(topic + '.json is out of date, run the build');
  if (!isCheck) writeFileSync(path, text);
}

const stacked = stackedForms(concepts);
const unknown = unknownWords(concepts, readKnownWords());
console.log(rows.length + ' concepts in the inventory, ' + concepts.length + ' with a full entry.');
console.log(stacked.length + ' Turkish example forms are outside the nine slots (--stacked lists them).');
if (process.argv.includes('--stacked')) console.log(stacked.join('\n'));
console.log(unknown.length + ' example sentences have a word that the band does not know (--words lists them).');
if (process.argv.includes('--words')) console.log(unknown.join('\n'));
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(problems.length + ' problems.');
  process.exitCode = 1;
}
