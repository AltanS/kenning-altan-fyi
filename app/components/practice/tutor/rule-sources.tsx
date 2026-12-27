/** Our own rule cards under a note of a model: what it was told, and the part of the two that a person can rely on. */
import { unitsOf, type LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { ownCourseOf, setupForCourse } from '../own/own-courses';
import { RuleLink } from '../session/rule-link';

export interface RuleSourcesProps {
  unitIds: readonly string[];
  content: LanguageContent;
  setup: LearnerSetup;
}

export function RuleSources({ unitIds, content, setup }: RuleSourcesProps) {
  const told = new Set(unitIds);
  const units = unitsOf(content).filter(({ id }) => told.has(id));
  if (units.length === 0) return null;
  return (
    <ul>
      {units.map((unit) => (
        <li key={unit.id}>
          <RuleLink unit={unit} lang={content.lang} setup={setupForCourse(setup, ownCourseOf(content.own, unit))} />
        </li>
      ))}
    </ul>
  );
}
