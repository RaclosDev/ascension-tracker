import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import { getConfirmation, settleConfirmation, subscribeConfirmation } from '../../lib/confirmation';

export function ConfirmationDialog({ scope }: { scope?: string }) {
  const request = useSyncExternalStore(subscribeConfirmation, getConfirmation, () => null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const acceptRef = useRef<HTMLButtonElement>(null);

  // Navigation, logout and unmount cancel an unanswered request instead of applying it later.
  useEffect(() => () => settleConfirmation(false), [scope]);

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) settleConfirmation(false);
      }}
    >
      {request && (
        <DialogContent
          className="overflow-y-auto"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (request.enterAccepts ? acceptRef : cancelRef).current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // What was accepted may have moved the page: the focus goes back without undoing it.
            request.trigger?.focus({ preventScroll: true });
            // Asked from a menu that has closed behind it: back to what opens the menu.
            if (document.activeElement !== request.trigger)
              request.trigger
                ?.closest('details')
                ?.querySelector('summary')
                ?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription className="whitespace-pre-line">
              {request.description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              ref={cancelRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => settleConfirmation(false)}
            >
              {request.cancelLabel ?? 'Cancelar'}
            </button>
            <button
              ref={acceptRef}
              type="button"
              className={request.destructive ? 'btn btn-danger' : 'btn btn-primary'}
              // Enter still held down from the button that asked is not an answer.
              onKeyDown={(event) => event.repeat && event.preventDefault()}
              onClick={() => settleConfirmation(true)}
            >
              {request.confirmLabel}
            </button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
