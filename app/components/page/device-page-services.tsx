import { useState, type ReactNode } from 'react';

import { devicePageServices } from '#app/lib/page/device-services';
import { PageServicesProvider } from '#app/lib/page/services';
import { useStore } from '#app/lib/store/use-live';

/** Hands the engines, the packs and the planner of this device to a screen of the page. */
export function DevicePageServices({ children }: { children: ReactNode }) {
  const store = useStore();
  const [services] = useState(() => devicePageServices(store));
  return <PageServicesProvider value={services}>{children}</PageServicesProvider>;
}
