/**
 * Asks for a reload when this tab has lost its store.
 *
 * It happens when another tab runs a newer build and upgrades the database, or
 * erases it. From then on nothing in this tab can be read or saved, so the notice
 * stays until the reader acts on it.
 *
 * The app may be anywhere at that moment, so this is a toast and not part of a
 * screen, and it reads its copy from the i18n instance and not through a hook.
 */
import i18n from '#app/i18n/i18n';
import { withToast } from './late-toast';

/** One notice, however often the store calls. */
const NOTICE_ID = 'store-closed';

export function showReloadNotice(): void {
  withToast((toast) =>
    toast(i18n.t('states:updateReady'), {
      id: NOTICE_ID,
      duration: Infinity,
      action: { label: i18n.t('states:updateAction'), onClick: () => window.location.reload() },
    }),
  );
}
