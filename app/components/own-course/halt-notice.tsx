/** Why the writing stands still, as `HALTS` says it, with its buttons. */
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ExternalLink, RotateCcw, Square, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { allowMoreUsd, failedTier, HALTS, type Halt, type HaltAction, type HaltKind } from '#app/lib/own-course/halt';
import { modelName, type Models } from '#app/lib/own-course/model-choice';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON } from './buttons';
import { Notice } from './notice';
import { useMoney } from './use-format';

const CREDITS = 'https://openrouter.ai/credits';

const ICONS = { square: Square, rotate: RotateCcw, offline: WifiOff, warning: TriangleAlert } satisfies Record<Halt['icon'], LucideIcon>;

export interface HaltNoticeProps {
  kind: HaltKind;
  run: RunView;
  /** The models the device uses now. They count from the next step. */
  models: Models;
  /** 0 hides "Finish with". */
  ready: number;
  onGo: () => void;
  onAllow: (usd: number) => void;
  onConnect: () => void;
  onFinish: () => void;
}

export function HaltNotice({ kind, run, models, ready, onGo, onAllow, onConnect, onFinish }: HaltNoticeProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const navigate = useNavigate();
  const halt: Halt = HALTS[kind];
  const tier = failedTier(run);
  const isOtherModel = models.advanced !== run.models.advanced || models.fast !== run.models.fast;
  const more = allowMoreUsd(run);
  const rest = run.restUsd === null ? null : money(run.restUsd);
  const values = { model: modelName(run.models[tier]), limit: money(run.limitUsd), price: rest ?? '' };
  // A line that names the price of the rest is left out when nobody knows it.
  const body = halt.body.filter((key) => rest !== null || (key !== 'haltKept' && key !== 'haltLimitBody')).map((key) => t(key, values));
  // Another model was chosen in Settings, so going on is worth a try again.
  const actions: readonly HaltAction[] = isOtherModel && !halt.actions.includes('go') && halt.actions.includes('otherModel') ? ['go', ...halt.actions] : halt.actions;

  function button(action: HaltAction, variant: 'default' | 'outline') {
    const onClick = {
      goFor: onGo,
      go: onGo,
      connect: onConnect,
      allow: () => onAllow(more),
      otherModel: () => void navigate('/settings#model'),
      openRouter: () => undefined,
    }[action];
    const label = {
      goFor: rest === null ? t('goOn') : t('goOnFor', { price: rest }),
      go: t('goOn'),
      connect: t('connectAgain'),
      allow: t('haltLimitAction', { price: money(more) }),
      otherModel: t('otherModel'),
      openRouter: t('haltMoneyAction'),
    }[action];
    if (action === 'openRouter') {
      return (
        <Button key={action} asChild variant={variant} className={BUTTON}>
          <a href={CREDITS} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" />
            {label}
          </a>
        </Button>
      );
    }
    return (
      <Button key={action} type="button" variant={variant} className={BUTTON} onClick={onClick}>
        {label}
      </Button>
    );
  }

  const hasFinish = halt.canFinish && ready > 0 && run.rewrite === null;
  return (
    <Notice icon={ICONS[halt.icon]} title={t(halt.title, values)} body={body} isWarning={halt.icon === 'warning'}>
      {actions.length === 0 && !hasFinish ? undefined : (
        <>
          {actions.map((action, index) => button(action, index === 0 ? 'default' : 'outline'))}
          {hasFinish && <TextButton onClick={onFinish}>{t('finishWith', { count: ready })}</TextButton>}
        </>
      )}
    </Notice>
  );
}
