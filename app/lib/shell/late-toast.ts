/**
 * Toasts for the code that is in the start of a page.
 *
 * The toaster comes after the first text (`late-part.ts`), and a toast that is
 * fired before it listens is lost. So a caller hands in what to show, and it is
 * shown as soon as the toaster is there. Code that comes later itself may use
 * `toast` of sonner directly.
 */
import type { toast } from 'sonner';

type Toast = typeof toast;

let announce = (_toast: Toast): void => undefined;
const listening = new Promise<Toast>((resolve) => {
  announce = resolve;
});

/** The toaster is on the page and listens. Only `ui/toaster.tsx` calls it. */
export function toasterIsThere(value: Toast): void {
  announce(value);
}

export function withToast(show: (value: Toast) => void): void {
  void listening.then((value) => show(value));
}
