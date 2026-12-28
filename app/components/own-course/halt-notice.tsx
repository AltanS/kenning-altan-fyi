/** Why the writing stands still, as `HALTS` says it, with its buttons. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, RotateCcw, Square, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';

import { Link } from '#app/components/link';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { connectionName, connectionOf, fundsPage, isFree, type CourseModels } from '#app/lib/own-course/course-models';
import { windowTokens } from '#app/lib/own-course/estimate';
import { allowMoreUsd, HALTS, type Halt, type HaltAction, type HaltKind } from '#app/lib/own-course/halt';
import { isSameModel } from '#app/lib/own-course/model-facts';
import { modelName } from '#app/lib/own-course/model-names';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { Notice } from './notice';
import { useCount, useMoney } from './use-format';

const ICONS = { square: Square, rotate: RotateCcw, offline: WifiOff, warning: TriangleAlert } satisfies Record<Halt['icon'], LucideIcon>;

/** 'page': a page of this app. 'web': one of a provider. */
type Way = { way: 'click'; onClick: () => void } | { way: 'page'; to: string } | { way: 'web'; href: string };

interface Choice {
  label: string;
  does: Way;
}

function HaltButton({ choice: { label, does }, isMain }: { choice: Choice; isMain: boolean }) {
  const variant = isMain ? 'default' : 'outline';
  const className = `${isMain ? MAIN_BUTTON : BUTTON} tabular-nums`;
  switch (does.way) {
    case 'click':
      return (
        <Button type="button" variant={variant} className={className} onClick={does.onClick}>
          {label}
        </Button>
      );
    case 'page':
      return (
        <Button asChild variant={variant} className={className}>
          <Link to={does.to}>{label}</Link>
        </Button>
      );
    case 'web':
      return (
        <Button asChild variant={variant} className={className}>
          <a href={does.href} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" />
            {label}
          </a>
        </Button>
      );
  }
}

export interface HaltNoticeProps {
  kind: HaltKind;
  run: RunView;
  /** What the device uses now. It counts from the next step. */
  models: CourseModels;
  /** 0 hides "Finish with". */
  ready: number;
  onGo: () => void;
  onAllow: (usd: number) => void;
  onFinish: () => void;
}

export function HaltNotice({ kind, run, models, ready, onGo, onAllow, onFinish }: HaltNoticeProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const count = useCount();
  const halt: Halt = HALTS[kind];
  const ref = run.problemAt ?? run.models.advanced;
  const connection = connectionOf(ref, models.connections);
  const { chosen } = models;
  const isOtherModel = chosen !== null && !(isSameModel(chosen.advanced, run.models.advanced) && isSameModel(chosen.fast, run.models.fast));
  const isFreeNow = chosen === null ? run.isFree : isFree(models);
  // The guess of the run is about the models of the run.
  const rest = run.restUsd === null || isOtherModel || isFreeNow ? null : money(run.restUsd);
  const more = allowMoreUsd(run);
  const funds = connection === null ? null : fundsPage(connection);
  const values = {
    model: modelName(ref.model),
    provider: connection === null ? modelName(ref.model) : connectionName(connection),
    limit: money(run.limitUsd),
    price: rest ?? '',
    tokens: count(windowTokens(models.facts.advanced?.cls ?? 'capable')),
  };

  /** No sentence names a price that nobody knows, or one where nothing costs money. */
  function lineOf(key: string): string | null {
    if (key === 'haltKept' && rest === null) return t('haltKeptPlain');
    if (key === 'haltLimitBody' && rest === null) return null;
    if (key === 'haltPaidAgain' && isFreeNow) return null;
    if (key === 'haltLostBody' && isFreeNow) return t('haltLostBodyFree');
    return t(key, values);
  }

  function choiceOf(action: HaltAction): Choice | null {
    switch (action) {
      case 'goFor':
        return { label: rest === null ? t('goOn') : t('goOnFor', { price: rest }), does: { way: 'click', onClick: onGo } };
      case 'go':
        return { label: t('goOn'), does: { way: 'click', onClick: onGo } };
      case 'allow':
        return { label: t('haltLimitAction', { price: money(more) }), does: { way: 'click', onClick: () => onAllow(more) } };
      case 'connect':
        return { label: t('connectAgain'), does: { way: 'page', to: MODELS_PATH } };
      case 'otherModel':
        return { label: t('otherModel'), does: { way: 'page', to: MODELS_PATH } };
      case 'settings':
        return { label: t('againSettings'), does: { way: 'page', to: MODELS_PATH } };
      case 'funds':
        return funds === null ? null : { label: t('haltMoneyAction', values), does: { way: 'web', href: funds } };
    }
  }

  // Another model was chosen in Settings, so going on is worth a try again.
  const isTryWorth = isOtherModel && models.reach === 'ready' && !halt.actions.includes('go') && halt.actions.includes('otherModel');
  const actions: readonly HaltAction[] = isTryWorth ? ['go', ...halt.actions] : halt.actions;
  const choices = actions.map(choiceOf).filter((choice) => choice !== null);
  const hasFinish = halt.canFinish && ready > 0 && run.rewrite === null;
  const body = halt.body.map(lineOf).filter((line) => line !== null);

  function buttons(): ReactNode {
    if (choices.length === 0 && !hasFinish) return undefined;
    return (
      <>
        {choices.map((choice, index) => (
          <HaltButton key={choice.label} choice={choice} isMain={index === 0} />
        ))}
        {hasFinish && <TextButton onClick={onFinish}>{t('finishWith', { count: ready })}</TextButton>}
      </>
    );
  }

  return (
    // "A model is connected again" is good news. Everything else holds the writing up.
    <Notice icon={ICONS[halt.icon]} tone={kind === 'connected' ? 'target' : 'miss'} title={t(halt.title, values)} body={body}>
      {buttons()}
    </Notice>
  );
}
