import { ArrowLeft, X } from 'lucide-react';

interface Props {
  title: string;
  canGoBack: boolean;
  onBack: () => void | Promise<void>;
  /** Without it the arrow is the only way out. */
  onClose?: () => void;
}
export function FoodSearchHeader({ title, canGoBack, onBack, onClose }: Props) {
  return (
    <div className="food-search-header">
      {canGoBack && (
        <button
          type="button"
          className="icon-btn min-w-11 min-h-11"
          aria-label="Volver"
          onClick={() => void onBack()}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
      )}
      <div className="food-search-title">{title}</div>
      {onClose && (
        <button
          type="button"
          className="icon-btn min-w-11 min-h-11"
          aria-label="Cerrar buscador de alimentos"
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
