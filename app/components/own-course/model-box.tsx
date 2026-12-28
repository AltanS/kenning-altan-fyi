/** Which model does what. A dotted line, as for everything that a model says or does. */
import type { ReactNode } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { MakerModels } from '#app/lib/own-course/run';
import { cn } from '#app/lib/utils';
import { ModelLabel } from './model-label';
import { BOX, INK } from './tones';

const ROLES = {
  writes: { label: 'writes', icon: Sparkles },
  checks: { label: 'checks', icon: ShieldCheck },
} as const;

export interface ModelBoxProps {
  does: keyof typeof ROLES;
  id: string;
  /** What the provider calls it. */
  name?: string | null;
  /** How it does that. */
  children?: ReactNode;
}

/** One entry of a `dl`. */
export function ModelBox({ does, id, name, children }: ModelBoxProps) {
  const { t } = useTranslation('own');
  const { label, icon: Icon } = ROLES[does];
  return (
    <div className={cn('rounded-lg px-3 py-2.5 text-sm', BOX.hint)}>
      <dt className={cn('flex items-center gap-1.5 text-xs font-medium', INK.hint)}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        {t(label)}
      </dt>
      <dd className="mt-1 font-semibold break-words">
        <ModelLabel id={id} name={name} />
      </dd>
      {children !== undefined && <dd className="mt-1 text-muted-foreground">{children}</dd>}
    </div>
  );
}

/** Both models of a run. */
export function RunModels({ models }: { models: MakerModels }) {
  return (
    <dl className="grid gap-2 sm:max-lg:grid-cols-2">
      <ModelBox does="writes" id={models.advanced.model} />
      <ModelBox does="checks" id={models.fast.model} />
    </dl>
  );
}
