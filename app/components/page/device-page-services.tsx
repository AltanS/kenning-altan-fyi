import { useState, type ReactNode } from 'react';

import { latePageServices } from '#app/lib/page/late-services';
import { PageServicesProvider } from '#app/lib/page/services';
import { loadLate } from '#app/lib/shell/late-part';
import { useStore } from '#app/lib/store/use-live';

const loadDeviceServices = loadLate(() => import('#app/lib/page/device-services'));

/** Hands the engines, the packs and the planner of this device to a screen of the page. Their code comes after the first text. */
export function DevicePageServices({ children }: { children: ReactNode }) {
  const store = useStore();
  const [services] = useState(() =>
    latePageServices(async () => (await loadDeviceServices()).devicePageServices(store)),
  );
  return <PageServicesProvider value={services}>{children}</PageServicesProvider>;
}
