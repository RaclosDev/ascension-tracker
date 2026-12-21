import { ArrowLeft, X } from 'lucide-react';

interface Props {
  title: string;
  canGoBack: boolean;
  onBack: () => void;
  onClose: () => void;
}
export function FoodSearchHeader({ title, canGoBack, onBack, onClose }: Props) {
  return (
    <div className="food-search-header">
      {canGoBack && (
        <button
          type="button"
          className="icon-btn min-w-11 min-h-11"
          aria-label="Volver"
          onClick={onBack}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
      )}
      <div className="food-search-title">{title}</div>
      <button
        type="button"
        className="icon-btn min-w-11 min-h-11"
        aria-label="Cerrar buscador de alimentos"
        onClick={onClose}
      >
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
