import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { StoreError } from '#app/lib/store/store-error';
import type { Store } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { NotebookViews } from './notebook-views';

/**
 * Whether this browser refuses to store anything, as some do in a private window. A store that only closed, after
 * an Erase in another tab, is something else, and the shell has its own notice for it.
 */
export async function refusesToStore(store: Pick<Store, 'kv'>): Promise<boolean> {
  try {
    await store.kv.get('deviceId');
    return false;
  } catch (cause) {
    return !(cause instanceof StoreError);
  }
}

interface StoreGateProps {
  current: ComponentProps<typeof NotebookViews>['current'];
  children: ReactNode;
}

/** A page of the notebook. Without storage it would wait for its rows for ever, so it says what is wrong instead. */
export function StoreGate({ current, children }: StoreGateProps) {
  const { t } = useTranslation('notebook');
  const store = useStore();
  const [isOff, setIsOff] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    async function ask(): Promise<void> {
      const isRefused = await refusesToStore(store);
      if (isCurrent) setIsOff(isRefused);
    }
    void ask();
    return () => {
      isCurrent = false;
    };
  }, [store]);

  if (!isOff) return children;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <NotebookViews current={current} />
      <p className="max-w-[46ch] py-4">{t('noStorage')}</p>
    </div>
  );
}
