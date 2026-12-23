import type { ReactNode } from 'react';
import { confirmAction } from '../../lib/confirmation';
import '../../styles/coach-library.css';

/** The state of a draft inside an editor's bar: its place is always there, so typing moves nothing. */
export function DraftNote({
  notice,
  hint,
  dirty,
  disabled,
  question,
  onDiscard,
}: {
  notice: ReactNode;
  /** What is still missing to save it. */
  hint?: string | null;
  dirty: boolean;
  disabled?: boolean;
  question: string;
  onDiscard: () => void;
}) {
  return (
    <div className="pe-draft">
      {(notice || dirty) && (
        <p>
          <span role="status">{notice}</span>
          {dirty && (
            <button
              type="button"
              className="pe-discard"
              aria-label="Descartar cambios locales"
              disabled={disabled}
              onClick={async () => {
                if (
                  await confirmAction({
                    title: 'Descartar cambios',
                    description: question,
                    confirmLabel: 'Descartar cambios',
                    destructive: true,
                  })
                )
                  onDiscard();
              }}
            >
              Descartar
            </button>
          )}
        </p>
      )}
      {hint && (
        <p className="pe-draft-hint" role="status" title={hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
