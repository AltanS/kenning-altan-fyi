/** The page that OpenRouter leads back to: it hands the code to the connection and goes back to where the learner was. */
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { SignInReturn } from '#app/lib/ai/model/sign-in';
import { reportError } from '#app/lib/report-error';
import { endSignIn, wayBack } from './ai-connect';
import type { AiServices } from './ai-services';

/** null while the parts of the browser are being made. */
export function useConnectReturn(ai: AiServices | null, isConnecting: boolean): void {
  const navigate = useNavigate();
  const { t } = useTranslation('ai');

  const settle = useEffectEvent(async (services: AiServices, returned: SignInReturn): Promise<void> => {
    try {
      const end = await endSignIn(services.connections, returned);
      if (end.state === 'failed') toast.error(t(end.problem === 'offline' ? 'signIn.offline' : 'signIn.failed'));
    } catch (cause) {
      reportError(cause, { operation: 'end-sign-in' });
      toast.error(t('signIn.failed'));
    }
    await navigate(wayBack(returned), { replace: true });
  });
  const goBack = useEffectEvent(() => void navigate(wayBack(null), { replace: true }));

  useEffect(() => {
    if (ai === null || !isConnecting) return;
    const returned = ai.signInReturn.read();
    if (returned === null) return goBack();
    // Without a code there is nothing to hand over: the learner said no, or loaded the page again.
    if (returned.answer === null) return void settle(ai, returned);
    // A code works one time, and StrictMode runs this twice.
    ai.signInReturn.finish(() => void settle(ai, returned));
  }, [ai, isConnecting]);
}
