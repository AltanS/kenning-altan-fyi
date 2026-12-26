/** Where the learner stands in the course. Nothing is locked: every unit can be read and practised. */
import { unitGate } from '#app/lib/tutor/plan/unit-gate';
import { skillKey, type Card, type Unit } from '#app/lib/tutor/types';
import type { LearnerSetup } from '../learner/learner-setup';

/** 'practising': it is in the plan. 'now': the learner is here. 'start': where the course would begin. */
export type UnitState = 'practising' | 'now' | 'start' | 'next' | 'later';

export interface UnitRow {
  unit: Unit;
  /** Its place in the course, from 1. */
  n: number;
  state: UnitState;
}

export interface UnitStatesInput {
  units: readonly Unit[];
  cards: ReadonlyMap<string, Card>;
  /** Where the course was begun. */
  profile: Pick<NonNullable<LearnerSetup['profile']>, 'source' | 'startUnit'> | null;
}

function currentKey({ units, cards, profile }: UnitStatesInput): string | null {
  const order = units.map((unit) => skillKey(unit.lang, unit.id));
  const met = order.flatMap((key) => cards.get(key) ?? []).filter((card) => card.status === 'active');
  if (profile?.source !== 'course' && met.length === 0) return null;
  const requires = new Map(
    units.map((unit) => [skillKey(unit.lang, unit.id), unit.requires.map((id) => skillKey(unit.lang, id))]),
  );
  const startAt = Math.max(
    0,
    units.findIndex((unit) => unit.id === profile?.startUnit),
  );
  // The same gate as the plan, so the list and the plan never name two different units.
  const opens = unitGate({ order, requires, cards, startAt });
  return (
    opens ??
    met.toSorted((a, b) => a.firstDay - b.firstDay || order.indexOf(a.itemKey) - order.indexOf(b.itemKey)).at(-1)
      ?.itemKey ??
    null
  );
}

export function unitStates(input: UnitStatesInput): UnitRow[] {
  const { units, cards } = input;
  const current = currentKey(input);
  const at = units.findIndex((unit) => skillKey(unit.lang, unit.id) === current);
  const stateOf = (unit: Unit, index: number): UnitState => {
    if (at < 0) return index === 0 ? 'start' : 'later';
    if (index === at) return 'now';
    if (cards.has(skillKey(unit.lang, unit.id))) return 'practising';
    return index === at + 1 ? 'next' : 'later';
  };
  return units.map((unit, index) => ({ unit, n: index + 1, state: stateOf(unit, index) }));
}

/** The unit the learner is at, or the first one. null for a course without units. */
export function currentUnit(rows: readonly UnitRow[]): UnitRow | null {
  return rows.find((row) => row.state === 'now' || row.state === 'start') ?? null;
}
