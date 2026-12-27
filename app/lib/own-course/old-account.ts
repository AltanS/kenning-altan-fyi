/**
 * What the screens settings/model-*.tsx still ask of a maker that held a key. The maker holds none now, so for them
 * nothing is ever connected.
 *
 * IT GOES WITH THOSE SCREENS, and with it connect.ts, connect-return.ts, account-line.ts, and in
 * app/components/own-course/ use-connect.ts, use-choice.ts, account-fault.tsx and the last half of use-maker.ts.
 */
export type Account =
  | { connected: false }
  | {
      connected: true;
      stayConnected: boolean;
      limitUsd: number | null;
      leftUsd: number | null;
      endsAt: string | null;
      warning: 'no-limit' | null;
    };

export type OldAccountCommand =
  | { type: 'connect'; code: string; verifier: string; stay: boolean }
  | { type: 'paste-key'; key: string; stay: boolean }
  | { type: 'stay'; stay: boolean }
  | { type: 'disconnect' };
