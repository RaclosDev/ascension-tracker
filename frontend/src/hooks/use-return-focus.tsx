import * as React from 'react';
import type * as DialogPrimitive from '@radix-ui/react-dialog';

type ContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>;
type Opener = React.RefObject<HTMLElement | null>;

/**
 * Notes who had the focus as the dialog goes in. Not in `onOpenAutoFocus`: a box with `autoFocus` has
 * taken it by then, and Radix does not even call it.
 */
function OpenerMark({ opener }: { opener: Opener }) {
  React.useInsertionEffect(() => {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, [opener]);
  return null;
}

/**
 * Dialogs opened from state, without a `DialogTrigger`, leave focus on the body when they close.
 * Hands it back to what had it on opening: `mark` goes inside the content.
 */
export function useReturnFocus(props: ContentProps = {}): {
  mark: React.ReactNode;
  onCloseAutoFocus: ContentProps['onCloseAutoFocus'];
} {
  const opener: Opener = React.useRef<HTMLElement | null>(null);
  return {
    mark: <OpenerMark opener={opener} />,
    onCloseAutoFocus: (event) => {
      props.onCloseAutoFocus?.(event);
      if (event.defaultPrevented || !opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus();
    },
  };
}
