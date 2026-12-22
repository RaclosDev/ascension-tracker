import type { SyntheticEvent } from 'react';

interface Props {
  label: string;
  negative: number[];
  positive: number[];
  onAdjust: (delta: number) => void;
  onInteract: () => void;
}

export function SetAdjustmentBar({ label, negative, positive, onAdjust, onInteract }: Props) {
  const keepInputFocus = (event: SyntheticEvent) => {
    event.preventDefault();
    onInteract();
  };
  const renderButtons = (values: number[], increase: boolean) =>
    values.map((delta) => (
      <button
        key={delta}
        type="button"
        onMouseDown={keepInputFocus}
        onTouchStart={keepInputFocus}
        onClick={(event) => {
          keepInputFocus(event);
          onAdjust(delta);
        }}
        className={increase ? 'set-adjust-up' : undefined}
      >
        {increase ? '+' : ''}
        {String(delta).replace('.', ',')}
      </button>
    ));
  return (
    <div
      onMouseDown={keepInputFocus}
      onTouchStart={keepInputFocus}
      className="set-adjust"
      role="group"
      aria-label={`Ajustar ${label}`}
    >
      {renderButtons(negative, false)}
      {renderButtons(positive, true)}
    </div>
  );
}
