import { InstallApp } from '#app/components/install-app';
import { ModelSettingsSlot } from '#app/components/model/model-settings-slot';
import type { Packs } from '#app/lib/packs/manifest';
import { AboutSection } from './about-section';
import { AccountSection } from './account-section';
import { DataSection } from './data-section';
import { browserVoices, readBrowserStorage, type ReadStorage, type Voices } from './device-facts';
import { DeviceSection } from './device-section';
import { LanguagesSection } from './languages-section';
import { VoiceSection } from './voice-section';

export interface SettingsScreenProps {
  /** null until the pack downloader is wired in: the list then says so. */
  packs: Packs | null;
  voices?: Voices;
  readStorage?: ReadStorage;
  onErased?: () => void;
}

export function SettingsScreen({ packs, voices = browserVoices, readStorage = readBrowserStorage, onErased }: SettingsScreenProps) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <LanguagesSection />
      <DeviceSection packs={packs} readStorage={readStorage} />
      <ModelSettingsSlot />
      <VoiceSection voices={voices} />
      <DataSection onErased={onErased} />
      {/* Renders nothing until the browser has said whether it can install. */}
      <div className="py-2">
        <InstallApp />
      </div>
      <AccountSection />
      <AboutSection />
    </div>
  );
}
