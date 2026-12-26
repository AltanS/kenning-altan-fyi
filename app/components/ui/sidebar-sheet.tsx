import type { CSSProperties, ReactNode } from 'react';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '#app/components/ui/sheet';

const SIDEBAR_WIDTH_MOBILE = '18rem';

export interface SidebarSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  side: 'left' | 'right';
  children: ReactNode;
}

/** The sidebar on a narrow screen. `sidebar.tsx` loads it after the first text. */
export function SidebarSheet({ isOpen, onOpenChange, side, children }: SidebarSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        className="bg-sidebar text-sidebar-foreground w-(--sidebar-width) p-0"
        style={
          // SAFETY: `--sidebar-width` is a CSS custom property, which `CSSProperties` cannot type. React forwards it
          // verbatim to the DOM style attribute.
          { '--sidebar-width': SIDEBAR_WIDTH_MOBILE } as CSSProperties
        }
        side={side}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>The app&apos;s main navigation.</SheetDescription>
        </SheetHeader>
        <div className="flex h-full w-full flex-col">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
