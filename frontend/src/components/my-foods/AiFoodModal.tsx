import React from 'react';
import { Mic, Square } from 'lucide-react';
import { FoodSheet } from '../food/FoodSheet';

interface AiFoodModalProps {
  isOpen: boolean;
  onClose: () => void;
  aiQuery: string;
  setAiQuery: (query: string) => void;
  isListening: boolean;
  toggleListening: (query: string) => void;
  stopListening: () => void;
  handleAiSubmit: (e: React.FormEvent) => void;
  pendingAiCount: number;
}

export default function AiFoodModal({
  isOpen,
  onClose,
  aiQuery,
  setAiQuery,
  isListening,
  toggleListening,
  stopListening,
  handleAiSubmit,
  pendingAiCount,
}: AiFoodModalProps) {
  if (!isOpen) return null;

  return (
    <FoodSheet
      title="Describir alimento"
      onClose={() => {
        stopListening();
        onClose();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        handleAiSubmit(e);
        onClose();
      }}
      footer={
        <button type="submit" className="btn btn-primary" disabled={!aiQuery.trim()}>
          {pendingAiCount > 0 ? `Buscando (${pendingAiCount})…` : 'Buscar alimento'}
        </button>
      }
    >
      <div className="food-describe">
        <textarea
          className="form-input"
          rows={4}
          aria-label="Qué alimento es"
          placeholder="Ej: natillas de proteína de Mercadona"
          value={aiQuery}
          onChange={(e) => setAiQuery(e.target.value)}
          autoFocus
        />
        <button
          type="button"
          className={`food-describe-mic${isListening ? ' recording-pulse-btn' : ''}`}
          data-listening={isListening || undefined}
          onClick={() => toggleListening(aiQuery)}
          aria-label={isListening ? 'Detener dictado' : 'Dictar por voz'}
        >
          {isListening ? (
            <Square size={18} aria-hidden="true" />
          ) : (
            <Mic size={18} aria-hidden="true" />
          )}
        </button>
      </div>
      {isListening && (
        <p className="food-describe-live" role="status">
          <span className="recording-dot" aria-hidden="true" /> Escuchando…
        </p>
      )}
    </FoodSheet>
  );
}
