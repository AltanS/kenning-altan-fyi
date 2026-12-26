import { useEffect, type CSSProperties } from 'react';
import { toast, Toaster as Sonner } from 'sonner';
import { SirenIcon, CheckIcon, AlertTriangleIcon } from 'lucide-react';

import { toasterIsThere } from '#app/lib/shell/late-toast';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * The colours of the app instead of those of sonner. Sonner knows only the theme of the system, and the reader can
 * choose another one in the app: then a white toast stood on the dark page. These tokens follow the class on `<html>`.
 */
const COLOURS: CSSProperties & Record<`--${string}`, string> = {
  '--normal-bg': 'hsl(var(--popover))',
  '--normal-text': 'hsl(var(--popover-foreground))',
  '--normal-border': 'hsl(var(--border))',
};

const Toaster = ({ theme, ...props }: ToasterProps) => {
  // The effects of a child run first, so sonner listens by now.
  useEffect(() => toasterIsThere(toast), []);
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      style={COLOURS}
      // Both offsets, because sonner switches at 600px and the app's tab bar
      // stays until `md`. The value is set in `app.css`.
      offset={{ bottom: 'var(--toast-offset-bottom)' }}
      mobileOffset={{ bottom: 'var(--toast-offset-bottom)' }}
      icons={{
        error: <SirenIcon className="text-destructive w-6 h-6" />,
        success: <CheckIcon className="text-success w-6 h-6" />,
        warning: <AlertTriangleIcon className="text-warning w-6 h-6" />,
      }}
      toastOptions={{
        classNames: {
          // Sonner's own styles stand in no layer, so only `!` wins over them.
          toast: 'group toast font-sans! text-sm! shadow-lg!',
          description: 'text-muted-foreground!',
          error: 'border border-destructive/20',
          success: 'border border-success/20',
          warning: 'border border-warning/20',
          actionButton: 'h-11! rounded-md! bg-primary! px-4! text-sm! text-primary-foreground!',
          cancelButton: 'h-11! rounded-md! bg-muted! px-4! text-sm! text-muted-foreground!',
          // It stays small to look at, and a thumb gets 44 px of it. On a phone the edge of the screen is 9 px to the
          // left of it, so the area grows to the right.
          closeButton:
            "border-border! bg-background! text-foreground! after:absolute after:-inset-y-3.5 after:-left-2 after:-right-5 after:content-['']",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
