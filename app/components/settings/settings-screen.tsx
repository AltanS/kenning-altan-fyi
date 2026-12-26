import { InstallApp } from '#app/components/install-app';
import { ModelSettingsSlot } from '#app/components/model/model-settings-slot';
import type { Packs } from '#app/lib/packs/manifest';
import type { ClosedWords } from '#app/lib/sync/client/closed-words';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';
import { AboutSection } from './about-section';
import { AccountSection } from './account-section';
import { DataSection } from './data-section';
import type { DeviceFiles } from './data-files';
import { readBrowserStorage, type ReadStorage, type Voices } from './device-facts';
import { DeviceSection } from './device-section';
import { LanguagesSection } from './languages-section';
import { ModelSection } from './model-section';
import { VoiceSection } from './voice-section';

export interface SettingsScreenProps {
  /** Both null until the browser's parts are made, which is after the first render. */
  packs: Packs | null;
  voices: Voices | null;
  /** null while the store has no export and import. */
  files?: DeviceFiles | null;
  /** The words on this device that are in no account. null on a page that has no closed databases. */
  leftOver?: LeftOverWords | null;
  /** The words of accounts that are signed out here. null on the same pages. */
  closed?: ClosedWords | null;
  readStorage?: ReadStorage;
  onErased?: () => void;
  /** The page is the way back from OpenRouter. */
  isConnecting?: boolean;
}

export function SettingsScreen({ packs, voices, files = null, leftOver = null, closed = null, readStorage = readBrowserStorage, onErased, isConnecting = false }: SettingsScreenProps) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <LanguagesSection />
      <DeviceSection packs={packs} readStorage={readStorage} />
      <ModelSettingsSlot />
      <ModelSection isConnecting={isConnecting} />
      <VoiceSection voices={voices} />
      <DataSection files={files} leftOver={leftOver} closed={closed} onErased={onErased} />
      {/* Renders nothing until the browser has said whether it can install. */}
      <div className="py-2">
        <InstallApp />
      </div>
      <AccountSection />
      <AboutSection />
    </div>
  );
}
