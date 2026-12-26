import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { User } from 'lucide-react';

import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';

/**
 * The control that opens the account menu. It is there from the first paint, and
 * the menu comes after it (`avatar-menu-later.tsx`).
 *
 * Below `sm` it is the circle alone, so the `aria-label` carries the meaning
 * whether or not the word beside it is drawn. The label is never the address: an
 * address is a long, variable string and it is the thing that made the old header
 * overflow. `pr-2 -mr-2` cancels the ghost button's right padding, so this control
 * sits the same distance from the header's right edge as the drawer trigger sits
 * from the left. It is 36 px high, and the `after` box makes the place to tap 44 px.
 */
export function AvatarButton(props: ComponentProps<typeof Button>) {
  const { t } = useTranslation();
  return (
    <Button variant="ghost" className="relative -mr-2 flex items-center gap-2 pr-2 after:absolute after:-inset-1" aria-label={t('account.menuLabel')} {...props}>
      <Avatar className="h-7 w-7">
        <AvatarFallback className="text-sm">
          <User className="h-4 w-4" aria-hidden="true" />
        </AvatarFallback>
      </Avatar>
      <span className="hidden text-sm sm:inline">{t('nav.account')}</span>
    </Button>
  );
}
