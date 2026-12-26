/** /settings/connect: the way back from OpenRouter. Settings, in the state "connecting", then back to where the reader was. */
import { useConnectReturn } from '#app/components/settings/use-connect-return';
import { SettingsPage } from '#app/components/settings/settings-page';

export { meta } from './settings';

export default function SettingsConnectRoute() {
  useConnectReturn();
  return <SettingsPage isConnecting />;
}
