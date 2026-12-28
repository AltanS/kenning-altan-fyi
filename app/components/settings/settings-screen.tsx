import { InstallApp } from '#app/components/install-app';
import type { Packs } from '#app/lib/packs/manifest';
import type { ClosedWords } from '#app/lib/sync/client/closed-words';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';
import { AboutSection } from './about-section';
import { AccountSection } from './account-section';
import { AiSection } from './ai-section';
import type { AiServices } from './ai-services';
import { DataSection } from './data-section';
import type { DeviceFiles } from './data-files';
import { readBrowserStorage, type ReadStorage, type Voices } from './device-facts';
import { DeviceSection } from './device-section';
import { LanguagesSection } from './languages-section';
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
  /** The model layer. null until the start of the app has given it. */
  ai?: AiServices | null;
}

export function SettingsScreen({ packs, voices, files = null, leftOver = null, closed = null, readStorage = readBrowserStorage, onErased, ai = null }: SettingsScreenProps) {
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-x-6 gap-y-8 pt-1 pb-6 lg:grid-cols-2 lg:items-start">
      <LanguagesSection />
      <DeviceSection packs={packs} readStorage={readStorage} />
      <AiSection ai={ai} />
      {/* Columns and not grid cells: two of these can render nothing, and columns leave no hole. They read down, then right. */}
      <div className="-mb-8 min-w-0 gap-x-6 *:mb-8 *:break-inside-avoid lg:col-span-2 lg:columns-2">
        <VoiceSection voices={voices} />
        <DataSection files={files} leftOver={leftOver} closed={closed} onErased={onErased} />
        {/* Renders nothing until the browser has said whether it can install. */}
        <div className="empty:hidden *:rounded-2xl *:p-5">
          <InstallApp />
        </div>
        <AccountSection />
      </div>
      <div className="min-w-0 lg:col-span-2">
        <AboutSection />
      </div>
    </div>
  );
}
