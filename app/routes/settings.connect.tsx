/** /settings/connect: the way back from OpenRouter. Settings, and then back to where the learner was. */
import { SettingsPage } from '#app/components/settings/settings-page';

export { meta } from './settings';

export default function SettingsConnectRoute() {
  return <SettingsPage isConnecting />;
}
