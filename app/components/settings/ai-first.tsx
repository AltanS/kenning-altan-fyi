/** "Who should answer your questions?" The first way has the only filled button. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { QuietButton } from '#app/components/model/quiet-button';
import { modelName } from '#app/lib/ai/model/names';
import type { ModelInfo, ModelRef } from '#app/lib/ai/model/port';
import type { Tutor } from '#app/lib/ai/tutor/contracts';
import type { DeviceModel } from '#app/lib/ai/lm/device-models';
import type { Lang } from '#app/lib/lang';
import { useMoney } from '#app/components/own-course/use-format';
import { cn } from '#app/lib/utils';
import type { FirstWay } from './ai-first-ways';
import { connectionName } from './ai-names';
import { StepRow, WideButton } from './ai-parts';
import { modelPrice } from './ai-prices';
import { per100, useAiText } from './use-ai-text';

export interface FirstWaysProps {
  ways: readonly FirstWay[];
  /** Of the model that the account has already. null: not known yet. */
  haveInfo: ModelInfo | null;
  /** The learned language. */
  lang: Lang;
  infoOf: Tutor['infoOf'];
  isLeaving: boolean;
  /** The question of the learner stands behind the sheet. false in Settings. */
  hasQuestion: boolean;
  onUse: (ref: ModelRef) => void;
  onDownload: (model: DeviceModel) => void;
  onSignIn: () => void;
  onOwn: () => void;
  onClose: () => void;
}

function Way({ title, lines, isMain, children }: { title: string; lines: readonly string[]; isMain: boolean; children: ReactNode }) {
  return (
    <section className={cn('mt-3 rounded-xl border bg-card p-4 shadow-xs', isMain && 'border-border-strong')}>
      <p className="font-semibold">{title}</p>
      {lines.map((line, at) => (
        <p key={line} className={cn('mt-1 text-sm', at > 0 && 'text-muted-foreground')}>
          {line}
        </p>
      ))}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function FirstWays(props: FirstWaysProps) {
  const { ways, haveInfo, lang, infoOf, isLeaving, hasQuestion, onUse, onDownload, onSignIn, onOwn, onClose } = props;
  const { t } = useTranslation('ai');
  const text = useAiText();
  const money = useMoney();

  const weakness = ({ family, cls }: DeviceModel): string => {
    const { samples, wrong, misfit } = infoOf({ family, cls, move: 'talk-scene', lang });
    if (samples === null || wrong === null || misfit === null) return t('tutor:info.none');
    return t('first.deviceWeak', { wrong: per100(wrong, samples), misfit: per100(misfit, samples) });
  };

  const haveBody = ({ ref, connection }: Extract<FirstWay, { kind: 'have' }>): string => {
    const model = modelName({ ref, place: connection.place, info: haveInfo });
    const price = haveInfo === null ? null : modelPrice('tutor', haveInfo);
    if (price?.kind !== 'questions') return t('first.haveBodyPlain', { model });
    return t('first.haveBody', { model, price: money(price.usd) });
  };

  const draw = (way: FirstWay, at: number): ReactNode => {
    const isMain = at === 0;
    const variant = isMain ? 'default' : 'outline';
    switch (way.kind) {
      case 'have':
        return (
          <Way key={way.kind} title={t('first.have', { provider: connectionName(way.connection) })} lines={[haveBody(way)]} isMain={isMain}>
            <WideButton variant={variant} onClick={() => onUse(way.ref)}>
              {t('first.haveGet')}
            </WideButton>
          </Way>
        );
      case 'device': {
        const size = text.size(way.model.bytes);
        const lines = [t('first.deviceBody', { size }), t('first.deviceGood') + ' ' + weakness(way.model)];
        return (
          <Way key={way.kind} title={t('first.device')} lines={lines} isMain={isMain}>
            <WideButton variant={variant} onClick={() => onDownload(way.model)}>
              {t('first.deviceGet', { size })}
            </WideButton>
          </Way>
        );
      }
      case 'account':
        return (
          <Way key={way.kind} title={t('first.account')} lines={[t('first.accountBody')]} isMain={isMain}>
            <WideButton variant={variant} pending={isLeaving} onClick={onSignIn}>
              {t('first.accountGet')}
            </WideButton>
          </Way>
        );
      case 'own':
        return <StepRow key={way.kind} title={t('first.own')} note={t('first.ownBody')} onOpen={onOwn} />;
    }
  };

  return (
    <>
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">{t('first.body')}</p>
      {ways.map(draw)}
      <div className="mt-3 flex flex-wrap items-center gap-x-5">
        <QuietButton onClick={onClose}>{t('first.notNow')}</QuietButton>
        {hasQuestion && <span className="text-xs text-muted-foreground">{t('first.stays')}</span>}
      </div>
    </>
  );
}
