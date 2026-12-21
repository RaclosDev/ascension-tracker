import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import { invalidateDiary } from '../../lib/nutrition/invalidateDiary';
import api from '../../api/client';
import { readAiImage } from '../../utils/aiImage';
import { getLocalDateString } from '../../utils/dateHelper';
import { formatNumber } from '../../utils/formatNumber';
import { useSpeechToText } from '../useSpeechToText';
import { useQueryClient } from '@tanstack/react-query';

export interface SuggestedFood {
  foodId?: string;
  foodName?: string;
  product?: string;
  description?: string;
  quantity?: number;
  unit?: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface MealOption {
  id?: string;
  mealIndex?: number;
  mealKey?: string;
  title?: string;
  mealName?: string;
  description?: string;
  summaryText?: string;
  estimatedKcal?: number;
  totalProtein?: number;
  totalCarbs?: number;
  totalFat?: number;
  totalMacros?: {
    kcal?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  };
  tags?: string[];
  suggestedFoods?: SuggestedFood[];
}

export interface ChatMessage {
  id: string;
  role: string;
  text: string;
  mealOptions?: MealOption[];
}

export interface NutritionSummary {
  remaining?: {
    kcal?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  };
}

export function useAiNutritionChef() {
  const queryClient = useQueryClient();
  const submittedOptionKeys = useRef(new Set<string>());
  const sendingMessage = useRef(false);
  const todayStr = getLocalDateString();
  const [summary, setSummary] = useState<NutritionSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [userInput, setUserInput] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [applyingOptionKey, setApplyingOptionKey] = useState<string | null>(null);
  const [appliedOptionKeys, setAppliedOptionKeys] = useState<Set<string>>(new Set());
  const [activeOptionIndices, setActiveOptionIndices] = useState<Record<string, number>>({});
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const { isListening, toggleListening, stopListening } = useSpeechToText({
    onTranscript: (text) => setUserInput(text),
    lang: 'es-ES',
  });

  // Fetch Assistant Summary (Remaining Macros)
  const fetchSummary = useCallback(
    async (date?: string | React.MouseEvent | React.ChangeEvent<HTMLInputElement>) => {
      setLoadingSummary(true);
      try {
        const queryDate = typeof date === 'string' ? date : todayStr;
        const res = await api.get(`/nutrition/ai/assistant-summary?date=${queryDate}`);
        setSummary(res.data);
      } catch (err: unknown) {
        console.error(
          'Error fetching assistant summary:',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setLoadingSummary(false);
      }
    },
    [todayStr],
  );

  useEffect(() => {
    fetchSummary(todayStr);
  }, [todayStr, fetchSummary]);

  // Initial welcome message once summary is loaded
  useEffect(() => {
    if (summary && chatMessages.length === 0) {
      const rem = summary.remaining || {};
      const kcalText = rem.kcal !== undefined ? `${formatNumber(rem.kcal)} kcal` : 'tus calorías';
      const pText = rem.protein !== undefined ? `${formatNumber(rem.protein)} g de proteína` : '';
      const cText = rem.carbs !== undefined ? `${formatNumber(rem.carbs)} g de hidratos` : '';
      const fText = rem.fat !== undefined ? `${formatNumber(rem.fat)} g de grasa` : '';
      const macroDetails = [pText, cText, fText].filter(Boolean).join(', ');

      setChatMessages([
        {
          id: 'welcome',
          role: 'assistant',
          text: `Hola. Para hoy te quedan unas **${kcalText}** (${macroDetails}).\n¿Qué te apetece comer? Puedo diseñarte una cena rápida, usar lo que tengas en la nevera o darte ideas saludables.`,
          mealOptions: [],
        },
      ]);
    }
  }, [summary, chatMessages.length]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatMessages, sending]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void readAiImage(file).then((image) => {
        if (image) setSelectedImage(image);
      });
    }
  };

  const handleSendMessage = async (customPrompt?: string | React.MouseEvent | React.FormEvent) => {
    const promptToSend = (typeof customPrompt === 'string' ? customPrompt : userInput).trim();
    if (!promptToSend && !selectedImage) return;
    if (sendingMessage.current) return;
    sendingMessage.current = true;

    stopListening();
    setUserInput('');

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      text: promptToSend,
      mealOptions: [],
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const history = chatMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }));

      const payload: Record<string, unknown> = {
        message: promptToSend,
        date: todayStr,
        chatHistory: history,
      };

      if (selectedImage) {
        const cleanBase64 = selectedImage.includes(',')
          ? selectedImage.split(',')[1]
          : selectedImage;
        payload.base64Image = cleanBase64;
      }

      const res = await api.post('/nutrition/ai/assistant-chat', payload, { timeout: 45000 });
      const data = res.data;

      const options =
        Array.isArray(data.mealOptions) && data.mealOptions.length > 0
          ? data.mealOptions
          : data.suggestedFoods && data.suggestedFoods.length > 0
            ? [
                {
                  id: 'opt-1',
                  title: 'Opción recomendada',
                  description: 'Diseñada para cuadrar tus macros.',
                  mealIndex: data.mealIndex,
                  mealKey: data.mealKey,
                  mealName: data.mealName,
                  suggestedFoods: data.suggestedFoods,
                  totalMacros: data.totalMacros,
                },
              ]
            : [];

      const aiMsgId = (Date.now() + 1).toString();
      const aiMsg: ChatMessage = {
        id: aiMsgId,
        role: 'assistant',
        text: data.reply || 'Aquí tienes las opciones calculadas para tus macros restantes:',
        mealOptions: options,
      };

      setChatMessages((prev) => [...prev, aiMsg]);
      setActiveOptionIndices((prev) => ({ ...prev, [aiMsgId]: 0 }));
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } }; message?: string };
      console.error(
        'AI Assistant Error:',
        e?.response?.data?.error || (err instanceof Error ? err.message : String(err)),
      );
      const errorMsg = 'Error conectando con el Asistente IA';
      toast.error(errorMsg);
      setChatMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          text: `Ocurrió un error: ${errorMsg}. Por favor, inténtalo de nuevo.`,
          mealOptions: [],
        },
      ]);
    } finally {
      sendingMessage.current = false;
      setSending(false);
      setSelectedImage(null);
    }
  };

  const handleQuickPrompt = (prompt: string) => {
    handleSendMessage(prompt);
  };

  const handleApplyOption = async (option: MealOption, optionKey: string) => {
    if (!option || !option.suggestedFoods || option.suggestedFoods.length === 0) return;
    if (submittedOptionKeys.current.has(optionKey)) return;
    submittedOptionKeys.current.add(optionKey);

    setApplyingOptionKey(optionKey);

    try {
      await api.post('/nutrition/ai/assistant-apply', {
        date: todayStr,
        mealIndex: option.mealIndex,
        mealKey: option.mealKey,
        foods: option.suggestedFoods,
      });

      toast.success(`${option.title || 'Opción'} añadida a tu diario de hoy.`);
      setAppliedOptionKeys((prev) => new Set([...prev, optionKey]));
      void invalidateDiary(queryClient);
      for (const key of ['foodLists', 'myFoodsData']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      fetchSummary(todayStr);
    } catch (err: unknown) {
      submittedOptionKeys.current.delete(optionKey);
      toast.error('Error al añadir la comida al diario');
      console.error(
        'Error al añadir la comida al diario:',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setApplyingOptionKey(null);
    }
  };

  return {
    todayStr,
    summary,
    loadingSummary,
    chatMessages,
    userInput,
    setUserInput,
    sending,
    selectedImage,
    setSelectedImage,
    fileInputRef,
    applyingOptionKey,
    appliedOptionKeys,
    activeOptionIndices,
    setActiveOptionIndices,
    chatBottomRef,
    isListening,
    toggleListening,
    stopListening,
    handleImageChange,
    handleSendMessage,
    handleQuickPrompt,
    handleApplyOption,
    fetchSummary,
  };
}
