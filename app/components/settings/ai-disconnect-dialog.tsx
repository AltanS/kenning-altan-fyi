/** "Disconnect OpenRouter?" It names what stops working. */
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import type { Connection, Role, Roles } from '#app/lib/ai/model/port';
import { ROLES } from '#app/components/model/device-files';
import type { Words } from './ai-connection-state';
import { connectionName } from './ai-names';
import { useAiText, type AiText } from './use-ai-text';

export function rolesOf(connectionId: string, roles: Roles): Role[] {
  return ROLES.filter((role) => roles[role]?.connectionId === connectionId);
}

/** What goes, what then has no model, and what stays at the provider. */
export function disconnectWords(connection: Connection, { affected, text }: { affected: readonly Role[]; text: Pick<AiText, 'roles'> }): Words[] {
  const provider = connectionName(connection);
  const values = { provider, roles: text.roles(affected) };
  const hasRoles = affected.length > 0;
  if (connection.place === 'cloud') {
    return [hasRoles ? { key: 'disconnect.body', values } : { key: 'disconnect.key' }, { key: 'disconnect.there', values }];
  }
  return hasRoles ? [{ key: 'disconnect.address' }, { key: 'disconnect.roles', values }] : [{ key: 'disconnect.address' }];
}

export interface DisconnectDialogProps {
  /** null: closed. */
  connection: Connection | null;
  roles: Roles;
  onClose: () => void;
  onDisconnect: (connectionId: string) => void;
}

export function DisconnectDialog({ connection, roles, onClose, onDisconnect }: DisconnectDialogProps) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  if (connection === null) return null;
  const lines = disconnectWords(connection, { affected: rolesOf(connection.id, roles), text });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('disconnect.title', { provider: connectionName(connection) })}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="grid gap-2">
              {lines.map((words) => (
                <p key={words.key}>{text.words(words)}</p>
              ))}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">{t('disconnect.keep')}</AlertDialogCancel>
          <AlertDialogAction className="h-11 bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60" onClick={() => onDisconnect(connection.id)}>
            {t('action.disconnect')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
