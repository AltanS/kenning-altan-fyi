/** Writes a topic file with one word per line, so that a change to a word is one changed line. */
import { LANGS } from '#app/lib/lang';
import type { Concept, Word } from '#app/lib/dictionary/contracts';

type Line = Concept['hint'] | Concept['notes'] | Concept['example'] | Word;

function line(name: string, value: Line, indent: string): string {
  return indent + JSON.stringify(name) + ': ' + JSON.stringify(value);
}

function renderConcept(concept: Concept): string {
  const head = [concept.id, concept.topic, concept.band, concept.pos].map((value) => JSON.stringify(value));
  const rows = [
    '    "id": ' + head[0] + ', "topic": ' + head[1] + ', "band": ' + head[2] + ', "pos": ' + head[3],
    ...(concept.hint === undefined ? [] : [line('hint', concept.hint, '    ')]),
    ...(concept.notes === undefined ? [] : [line('notes', concept.notes, '    ')]),
    '    "words": {\n' + LANGS.map((lang) => line(lang, concept.words[lang], '      ')).join(',\n') + '\n    }',
    line('example', concept.example, '    '),
    line('exampleForm', concept.exampleForm, '    '),
  ];
  return '  {\n' + rows.join(',\n') + '\n  }';
}

export function renderTopic(concepts: readonly Concept[]): string {
  return '[\n' + concepts.map(renderConcept).join(',\n') + '\n]\n';
}
