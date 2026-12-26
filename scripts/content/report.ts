import type { UnitCheck } from '#app/lib/tutor/types';

export type CheckName = Exclude<UnitCheck, 'human'>;
export const CHECK_NAMES: readonly CheckName[] = ['schema', 'keys', 'forms', 'vocabulary', 'languagetool', 'zemberek', 'blind2'];

export interface Finding {
  check: CheckName;
  file: string;
  /** Item, concept or rule that the finding is about. */
  id: string;
  message: string;
}

/** 'not-run' is never a pass: it is printed, and it never reaches a file's `checks` list. */
export type CheckOutcome =
  | { check: CheckName; status: 'ran'; findings: Finding[] }
  | { check: CheckName; status: 'not-run'; cause: SkipCause; reason: string; findings: Finding[] };

/** 'missing-input' is work that is not written yet, 'missing-tool' is a machine that cannot prove anything. */
export type SkipCause = 'missing-tool' | 'missing-input';

export type Say = (id: string, message: string) => void;

export function collector(check: CheckName, file: string, into: Finding[]): Say {
  return (id, message) => into.push({ check, file, id, message });
}
