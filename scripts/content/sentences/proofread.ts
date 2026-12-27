/** The last filter of SPEC 7: LanguageTool clean for de, en, es, and every Turkish word read by Zemberek. */
import type { SentenceRow } from '#app/lib/dictionary/contracts';
import { checkLanguageTool } from '../checks/languagetool';
import { checkTurkish } from '../checks/turkish';
import type { Corpus } from '../load';
import type { Finding } from '../report';
import type { Tools } from '../run';

export function proofread(rows: readonly SentenceRow[], names: string[], tools: Pick<Tools, 'languageTool' | 'morphology'>): SentenceRow[] {
  const corpus: Corpus = {
    units: [], scenes: [], concepts: [], phrases: [], tags: new Map(), teacherNotes: new Map(),
    functionWords: {}, names, findings: [],
    records: new Map(), decisions: new Map(),
    sentences: [{ file: 'bank', value: [...rows], json: null, isTarget: true }],
  };
  const findings: Finding[] = [];
  if (rows.some((row) => row.lang === 'tr')) checkTurkish(corpus, [], tools.morphology, findings);
  checkLanguageTool(corpus, [], tools.languageTool, findings);
  const rejected = new Set(findings.map((finding) => finding.id));
  return rows.filter((row) => !rejected.has(row.id));
}
