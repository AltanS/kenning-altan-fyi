/** Connected: the account, the two models, and the limit for one course. */
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';

import { type ModelChoice, type useKeepChoice } from '#app/components/own-course/use-choice';
import { formatDay, useMoney } from '#app/components/own-course/use-format';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import { LIMITS_USD, sameCompany } from '#app/lib/own-course/model-choice';
import type { Account } from '#app/lib/own-course/worker/protocol';
import { ModelPicker } from './model-picker';
import { SelectRow, SettingsRow, SwitchRow } from './row';

type Connected = Extract<Account, { connected: true }>;

export function ModelConnected({
  account,
  choice,
  keep,
  onDisconnect,
}: {
  account: Connected;
  choice: ModelChoice;
  keep: ReturnType<typeof useKeepChoice>;
  onDisconnect: () => void;
}) {
  const { t, i18n } = useTranslation('settings');
  const money = useMoney();
  const { leftUsd, limitUsd, endsAt } = account;
  const state =
    leftUsd === null || limitUsd === null || endsAt === null
      ? undefined
      : t('modelConnected', { left: money(leftUsd), limit: money(limitUsd), day: formatDay(new Date(endsAt), i18n.language) });
  const company = sameCompany(choice.models);

  return (
    <div className="mt-3 border-t">
      <SettingsRow label={t('modelAccount')} hint={state}>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4"
          onClick={() => {
            maker.send({ type: 'disconnect' });
            onDisconnect();
          }}
        >
          {t('modelDisconnect')}
        </Button>
      </SettingsRow>
      {limitUsd === null && (
        <p className="flex items-start gap-2 border-b py-3 text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          {t('modelKeyOpen')}
        </p>
      )}
      <SwitchRow
        label={t('modelStay')}
        hint={t('modelStayHint')}
        checked={account.stayConnected}
        onChange={(stay) => {
          maker.send({ type: 'stay', stay });
          keep('makerStay', stay);
        }}
      />
      <ModelPicker tier="advanced" models={choice.models} onPick={(models) => keep('makerModels', models)} />
      <ModelPicker tier="fast" models={choice.models} onPick={(models) => keep('makerModels', models)} />
      {company !== null && (
        <output className="flex items-start gap-2 border-b py-3 text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          {t('modelSame', { company })}
        </output>
      )}
      <SelectRow
        label={t('modelLimit')}
        hint={t('modelLimitHint')}
        value={String(choice.limitUsd)}
        options={LIMITS_USD.map((usd) => ({ value: String(usd), label: money(usd) }))}
        onChange={(value) => keep('makerLimitUsd', Number(value))}
      />
    </div>
  );
}
