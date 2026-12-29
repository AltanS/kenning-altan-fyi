import { KenningMark } from '#app/components/kenning-mark';
import { TranslateFrame } from '#app/components/page/translate-frame';
import { APP_NAME } from '#app/lib/app-name';
import { practiceSubItems, primaryNavigationItems } from './app-sidebar';

/**
 * A text in the static file. The file is the same for every language, so the place
 * is empty, and the head script fills it as soon as the texts are there, long
 * before React runs. `dangerouslySetInnerHTML` says that the content is not
 * React's: it then leaves the text alone when it takes the page over.
 */
function FrameText({ place }: { place: string }) {
  return <span data-copy={place} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />;
}

function frameText(place: string) {
  return <FrameText place={place} />;
}

/** First-level Practice rows in the static frame, matching the real sidebar so nothing shifts on hydration. */
function PracticeGroupFrame() {
  return (
    <div className="p-2">
      <span className="flex h-8 items-center px-2 text-xs font-medium text-sidebar-foreground/70">
        <FrameText place="common.nav.practice" />
      </span>
      <div className="flex flex-col gap-1">
        {practiceSubItems.map(({ id, labelKey, icon: Icon }) => (
          <span key={id} className="flex h-9 items-center gap-2 p-2 text-sm pointer-coarse:h-11">
            <Icon className="size-4 shrink-0" />
            <FrameText place={labelKey.replace(':', '.')} />
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * What the static app document shows until the screen is there: the header, the
 * three places, and on "/" the empty box.
 *
 * THE SAME BYTES GO OUT FOR EVERY ADDRESS, LANGUAGE AND READER. So everything that
 * depends on one of them is settled by the head script: it writes the texts, and it
 * marks `<html>` with what the address has. `data-start` is there on "/", and
 * `data-tabs="none"` on a full page without tabs. Without scripts the file shows
 * boxes and no word, and never a wrong one.
 *
 * NO CONTROL, and hidden from a screen reader: nothing here can be used yet. The
 * boxes have the sizes of the real ones, so nothing moves when they arrive.
 */
export function AppFrame() {
  return (
    <div className="flex min-h-svh w-full" aria-hidden="true">
      <div className="hidden w-64 shrink-0 border-r bg-sidebar text-sidebar-foreground md:block">
        <div className="flex h-16 items-center gap-3 border-b border-brand-ink/20 px-4">
          <KenningMark className="size-8 shrink-0" />
          <span className="font-display text-lg font-semibold">{APP_NAME}</span>
        </div>
        <div className="p-2 pt-3">
          <div className="h-[64px] rounded-xl border bg-card/60 pointer-coarse:h-[68px]" />
        </div>
        <div className="p-2">
          <span className="flex h-8 items-center px-2 text-xs font-medium text-sidebar-foreground/70">
            <FrameText place="common.nav.groupLabel" />
          </span>
          <div className="flex flex-col gap-1">
            {primaryNavigationItems
              .filter((item) => item.tab !== 'practice')
              .map((item) => (
                <span key={item.to} className="flex h-9 items-center gap-2 p-2 text-sm pointer-coarse:h-11">
                  <item.icon className="size-4 shrink-0" />
                  <FrameText place={`common.${item.labelKey}`} />
                </span>
              ))}
          </div>
        </div>
        <PracticeGroupFrame />
      </div>
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        <div className="flex min-h-14 shrink-0 items-center gap-2.5 border-b border-brand-ink/20 bg-card px-4 md:min-h-16">
          <span className="flex h-11 items-center gap-1.5 px-3 md:hidden">
            <KenningMark className="size-7" />
            <span className="size-5" />
          </span>
          <span className="hidden truncate font-display text-lg leading-tight font-semibold tracking-tight in-data-start:block md:pl-[53px] md:text-xl">
            <FrameText place="common.nav.translate" />
          </span>
        </div>
        <div className="flex-1 px-4 py-3 md:p-6">
          <TranslateFrame textOf={frameText} />
        </div>
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] in-data-[tabs=none]:hidden md:hidden">
          <div className="flex h-14 items-stretch">
            {primaryNavigationItems.map((item) => (
              <span
                key={item.to}
                className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-medium text-muted-foreground"
              >
                <item.icon className="h-5 w-5" />
                <span className="max-w-full truncate">
                  <FrameText place={`common.${item.labelKey}`} />
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
