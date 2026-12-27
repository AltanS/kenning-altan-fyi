/**
 * What the limits on forms and mails take this browser's address for.
 *
 * WHY IT IS A PAGE. Everything the limits do rests on `TRUST_PROXY`, the number of proxies in front of this
 * server. Too low, and all readers are counted as one, so one of them locks out the rest. Too high, and a
 * caller writes the address it is counted under. Neither raises an error, and no test can see it, because a
 * test brings its own header. Only the real chain can answer.
 *
 * Not translated, like the whole owner area.
 */
import type { Route } from './+types/whoami-ip';

import { CONFIG } from '#app/config';
import { CLIENT_IP_HEADER, clientNetwork } from '#app/middleware/rate-limit';

export const handle = {
  title: 'Client address',
};

export function loader({ request }: Route.LoaderArgs) {
  return {
    forwardedFor: request.headers.get('x-forwarded-for'),
    address: request.headers.get(CLIENT_IP_HEADER),
    network: clientNetwork(request),
    // A number of hops, a boolean or a list of addresses, so it is shown as text.
    trustProxy: String(CONFIG.server.trustProxy),
  };
}

function Row({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border-b py-3 last:border-b-0">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-ink">{label}</dt>
      <dd className="mt-1 break-all font-mono text-sm">{value}</dd>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export default function WhoamiIpRoute({ loaderData }: Route.ComponentProps) {
  const { forwardedFor, address, network, trustProxy } = loaderData;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        What the limits on forms and mails see for this request. Load this page from a machine outside the server and
        check that the address is yours and not that of Traefik.
      </p>

      <dl className="rounded-lg border bg-card p-4">
        <Row
          label="X-Forwarded-For, raw"
          value={forwardedFor ?? 'absent'}
          hint="The whole header as it came. A caller can write everything in it except the last entry."
        />
        <Row label="Address" value={address ?? 'none'} hint="What the server made of the header, under TRUST_PROXY." />
        <Row
          label="Counted as"
          value={network}
          hint="An IPv6 address is counted with its whole network. 'unknown' means that everybody shares one counter."
        />
        <Row label="TRUST_PROXY" value={trustProxy} hint="One hop: Traefik, then this server." />
      </dl>
    </div>
  );
}
