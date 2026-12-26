/** A key without a spending limit: what that means, and the way to a key with one. */
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';

import { AccountFault } from '#app/components/own-course/account-fault';
import { BUTTON } from '#app/components/own-course/buttons';
import { Notice } from '#app/components/own-course/notice';
import { useConnect } from '#app/components/own-course/use-connect';
import { useMoney } from '#app/components/own-course/use-format';
import { Button } from '#app/components/ui/button';

export interface NoLimitProps {
  /** The limit per course that the app keeps to. */
  limitUsd: number;
  /** Where the reader comes back to. */
  back: string;
  stay: boolean;
  /** false while calls run: leaving the page would cut them off. */
  canConnect: boolean;
}

export function ModelNoLimit({ limitUsd, back, stay, canConnect }: NoLimitProps) {
  const { t } = useTranslation(['settings', 'own']);
  const money = useMoney();
  const { connect, failed, isLeaving } = useConnect({ back, stay });
  return (
    <>
      <Notice icon={TriangleAlert} title={t('modelNoLimit')} body={[t('modelNoLimitBody', { limit: money(limitUsd) })]} isWarning>
        {canConnect ? (
          <>
            <Button type="button" variant="outline" className={BUTTON} pending={isLeaving} onClick={connect}>
              {t('own:connectAgain')}
            </Button>
            <span className="text-sm text-muted-foreground">{t('modelNoLimitFix')}</span>
          </>
        ) : undefined}
      </Notice>
      <AccountFault problem={failed} />
    </>
  );
}
