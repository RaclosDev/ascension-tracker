import { useState, useRef } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { aiErrorMessage } from '../../utils/aiError';
import { useSpeechToText } from '../useSpeechToText';

export function useAiAssistant(fetchData: () => void) {
  const [aiQuery, setAiQuery] = useState('');
  const pendingQueries = useRef(new Set<string>());
  const { isListening, toggleListening, cancelListening, corrected } = useSpeechToText({
    onTranscript: setAiQuery,
    lang: 'es-ES',
  });
  const [pendingAiCount, setPendingAiCount] = useState(0);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);

  const handleAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    const queryText = aiQuery.trim();
    if (pendingQueries.current.has(queryText)) return;
    pendingQueries.current.add(queryText);
    cancelListening();
    setAiQuery('');
    setPendingAiCount((p) => p + 1);
    toast(`Buscando "${queryText}"...`, { duration: 2000 });
    try {
      await api.post('/nutrition/ai/food', { text: queryText }, { timeout: 45000 });
      toast.success(`"${queryText}" añadido`);
      fetchData();
    } catch (e: unknown) {
      toast.error(aiErrorMessage(e, 'No se ha podido crear el alimento'));
      setAiQuery((current) => current || queryText);
    } finally {
      pendingQueries.current.delete(queryText);
      setPendingAiCount((p) => Math.max(0, p - 1));
    }
  };

  return {
    aiQuery,
    setAiQuery: (text: string) => {
      corrected(text);
      setAiQuery(text);
    },
    isListening,
    toggleListening,
    cancelListening,
    pendingAiCount,
    isAiModalOpen,
    setIsAiModalOpen,
    handleAiSubmit,
  };
}
