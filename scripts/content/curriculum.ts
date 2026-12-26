/**
 * What content/CURRICULUM.md fixes per unit and a machine can hold a unit to: the item types it names and
 * the tags of its "Errors" list. The file is read, not copied, so it stays the one place.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ExerciseType } from '#app/lib/tutor/types';

export interface UnitPlan {
  types: ExerciseType[];
  tags: string[];
}

const TYPES: readonly ExerciseType[] = ['choose', 'gap', 'order', 'form', 'translate'];
const CURRICULUM = resolve(import.meta.dirname, '../../content/CURRICULUM.md');

export function parseCurriculum(text: string): Map<string, UnitPlan> {
  const sections = text.split(/^### /mu).slice(1);
  return new Map(
    sections.map((section) => {
      const [id = ''] = section.split(/\s/u);
      return [id, { types: itemTypes(section), tags: errorTags(section) }];
    }),
  );
}

function itemTypes(section: string): ExerciseType[] {
  // "**Items** form (pres.*), gap. Avoid ..." The list ends at the first full stop outside brackets.
  const [, rest = ''] = section.split('**Items**');
  const [list = ''] = rest.replace(/\([^)]*\)/gu, '').split(/[.\n]/u);
  return TYPES.filter((type) => new RegExp(`\\b${type}\\b`, 'u').test(list));
}

function errorTags(section: string): string[] {
  const [, rest = ''] = section.split('**Errors**');
  const [list = ''] = rest.split(/^- \*\*/mu);
  return [...list.matchAll(/^\s+- `([a-z]{2}\.[\w.-]+)`/gmu)].map((match) => match[1] ?? '');
}

export function readCurriculum(): Map<string, UnitPlan> {
  return parseCurriculum(readFileSync(CURRICULUM, 'utf8'));
}
