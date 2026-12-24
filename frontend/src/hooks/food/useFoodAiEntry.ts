import {
  useState,
  useCallback,
  useRef,
  useEffect,
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { aiErrorMessage } from '../../utils/aiError';
import { readAiImage } from '../../utils/aiImage';

type Options = {
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  selectedMealIndex: number;
  selectedMealKey?: string;
  date?: string;
  stopListening: () => void;
  onLogAdded?: () => void;
  onClose?: () => void;
  /** Whether what is sent from here is still what is being looked at. */
  onScreen?: boolean;
};

export function useFoodAiEntry({
  query,
  setQuery,
  selectedMealIndex,
  selectedMealKey,
  date,
  stopListening,
  onLogAdded,
  onClose,
  onScreen = true,
}: Options) {
  // Each time it is left counts: the answer only closes the visit that asked for it.
  const visit = useRef(0);
  useEffect(
    () => () => {
      visit.current++;
    },
    [onScreen],
  );
  const [selectedImage, setSelectedImage] = useState<string | ArrayBuffer | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastPicked = useRef(0);
  const [aiSubmitting, setAiSubmitting] = useState(false);
  const submitting = useRef(false);
  const [aiElapsedSeconds, setAiElapsedSeconds] = useState(0);
  const handleImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Quitar la foto y elegir la misma también es un cambio.
    e.target.value = '';
    const picked = ++lastPicked.current;
    const image = await readAiImage(file);
    // Another one was chosen, or this one left behind, while it was read.
    if (image && picked === lastPicked.current) setSelectedImage(image);
  };

  const chooseImage = useCallback((image: string | ArrayBuffer | null) => {
    lastPicked.current++;
    setSelectedImage(image);
  }, []);

  const getAiStatusText = (seconds: number) => {
    if (seconds < 3) return 'Interpretando alimentos y raciones…';
    if (seconds < 8) return 'Calculando macronutrientes con IA…';
    if (seconds < 15) return 'Estructurando desglose nutricional…';
    return 'Finalizando registro de comidas…';
  };

  const submitAiPrompt = async () => {
    if (submitting.current) return;
    if (!query.trim() && !selectedImage)
      return toast.error('Escribe algo o adjunta una foto primero');
    submitting.current = true;
    const asked = visit.current;
    stopListening();
    const queryText = query.trim();
    setAiSubmitting(true);
    setAiElapsedSeconds(0);
    const startTime = Date.now();
    const loadingToast = toast.loading('Procesando con IA…');
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      setAiElapsedSeconds(elapsed);
      if (elapsed >= 3) {
        toast.loading(`Procesando con IA (${elapsed} s)…`, { id: loadingToast });
      }
    }, 1000);

    const payload: Record<string, unknown> = {
      text: queryText,
      mealIndex: selectedMealIndex,
      mealKey: selectedMealKey,
      date,
    };
    if (selectedImage) {
      const rawImage = typeof selectedImage === 'string' ? selectedImage : '';
      const cleanBase64 = rawImage.includes(',') ? rawImage.split(',')[1] : rawImage;
      payload.base64Image = cleanBase64;
    }

    try {
      const res = await api.post('/nutrition/ai/log', payload, { timeout: 45000 });
      const count = Array.isArray(res.data) ? res.data.length : 1;
      toast.dismiss(loadingToast);
      if (!count) {
        toast.error('La IA no ha reconocido ningún alimento');
        return;
      }
      const where = selectedMealIndex === -1 ? ' en tus comidas' : '';
      toast.success(
        count === 1 ? `1 alimento añadido${where}` : `${count} alimentos añadidos${where}`,
      );
      setQuery((current) => (current.trim() === queryText ? '' : current));
      setSelectedImage((current) => (current === selectedImage ? null : current));
      onLogAdded?.();
      if (visit.current === asked) onClose?.();
    } catch (e: unknown) {
      toast.dismiss(loadingToast);
      toast.error(aiErrorMessage(e, 'No se han podido apuntar los alimentos'));
      console.error('Error procesando texto con IA:', e instanceof Error ? e.message : String(e));
      // El texto y la imagen se conservan para que el usuario no pierda su entrada
    } finally {
      submitting.current = false;
      clearInterval(timer);
      setAiSubmitting(false);
      setAiElapsedSeconds(0);
    }
  };

  return {
    selectedImage,
    setSelectedImage: chooseImage,
    fileInputRef,
    handleImageChange,
    aiSubmitting,
    aiElapsedSeconds,
    getAiStatusText,
    submitAiPrompt,
  };
}
