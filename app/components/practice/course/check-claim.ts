import type { Unit } from '#app/lib/tutor/types';

/** What may be said about how the course was checked. It holds for every unit, or it is not said. */
export type CheckClaim = 'humanRead' | 'machineChecked' | 'notRead';

const isMachineChecked = ({ checks }: Unit): boolean =>
  checks.includes('blind2') && (checks.includes('languagetool') || checks.includes('zemberek'));

export function checkClaim(units: readonly Unit[]): CheckClaim {
  if (units.length > 0 && units.every((unit) => unit.checks.includes('human'))) return 'humanRead';
  return units.length > 0 && units.every(isMachineChecked) ? 'machineChecked' : 'notRead';
}
