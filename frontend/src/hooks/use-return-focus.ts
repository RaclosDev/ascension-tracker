import * as React from 'react';
import type * as DialogPrimitive from '@radix-ui/react-dialog';

type ContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>;

/**
 * Dialogs opened from state, without a `DialogTrigger`, leave focus on the body when they close.
 * Remembers what had focus on opening and hands it back.
 */
export function useReturnFocus(
  props: ContentProps = {},
): Pick<ContentProps, 'onOpenAutoFocus' | 'onCloseAutoFocus'> {
  const opener = React.useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event) => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) opener.current = active;
      props.onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event) => {
      props.onCloseAutoFocus?.(event);
      if (event.defaultPrevented || !opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus();
    },
  };
}
