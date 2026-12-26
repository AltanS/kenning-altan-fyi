import { useState } from 'react';

import { latePart, useLatePart } from '#app/lib/shell/late-part';
import { AvatarButton } from './avatar-button';

const avatarMenu = latePart(async () => (await import('./avatar-menu')).AvatarMenu);

/**
 * The account control of the header. The button is there at once, its menu comes
 * after the first text. A tap that is faster than the menu is not lost: the menu
 * opens when it is there. The keyboard stays where it was.
 */
export function AvatarMenuLater() {
  const AvatarMenu = useLatePart(avatarMenu);
  const [wasTapped, setWasTapped] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  if (AvatarMenu !== null) return <AvatarMenu defaultOpen={wasTapped} takesFocus={hasFocus} />;
  return (
    <AvatarButton
      aria-haspopup="menu"
      aria-expanded={false}
      onClick={() => setWasTapped(true)}
      onFocus={() => setHasFocus(true)}
      onBlur={() => setHasFocus(false)}
    />
  );
}
