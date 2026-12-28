/** One role: what it does, the model that has it, and one honest line. The whole row opens the sheet of the role. */
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';

import type { Role } from '#app/lib/ai/model/port';
import { cn } from '#app/lib/utils';

export const ROLE_COPY = {
  tutor: { name: 'role.tutor', hint: 'role.tutorHint', pick: 'pick.tutor' },
  fast: { name: 'role.fast', hint: 'role.fastHint', pick: 'pick.fast' },
  advanced: { name: 'role.advanced', hint: 'role.advancedHint', pick: 'pick.advanced' },
} as const satisfies Record<Role, { name: string; hint: string; pick: string }>;

export interface RoleRowProps {
  role: Role;
  /** "Gemma 4 E4B, on this device". null: nobody has the role. */
  model: string | null;
  /** What our tests say, or what a course costs. */
  line: string | null;
  onOpen: () => void;
}

export function RoleRow({ role, model, line, onOpen }: RoleRowProps) {
  const { t } = useTranslation('ai');
  const { name, hint } = ROLE_COPY[role];
  return (
    <div className="py-1">
      <button
        type="button"
        onClick={onOpen}
        className="-mx-2 grid min-h-14 w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-md px-2 py-2 text-left outline-none transition-colors hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="grid min-w-0 gap-x-6 gap-y-1.5 sm:grid-cols-2 sm:items-center">
          <span className="min-w-0">
            <span className="block">{t(name)}</span>
            <span className="block text-xs text-muted-foreground">{t(hint)}</span>
          </span>
          <span className="min-w-0 sm:text-right">
            <span className={cn('block text-sm wrap-anywhere', model === null ? 'text-muted-foreground' : 'font-semibold')}>{model ?? t('role.empty')}</span>
            {line !== null && <span className="block text-xs text-muted-foreground tabular-nums">{line}</span>}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
      </button>
    </div>
  );
}
