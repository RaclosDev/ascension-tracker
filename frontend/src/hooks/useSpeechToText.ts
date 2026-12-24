import { useState, useRef, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';

/**
 * Speech-to-text over the Web Speech API. Restarts on silence timeouts instead of cutting off,
 * and avoids InvalidStateError and duplicated text across restarts.
 */
interface SpeechToTextOptions {
  onTranscript?: (text: string) => void;
  lang?: string;
}

interface SpeechRecognitionResult {
  [index: number]: { transcript: string };
}

interface SpeechRecognitionEvent {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
}

export function useSpeechToText({ onTranscript, lang = 'es-ES' }: SpeechToTextOptions = {}) {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldListenRef = useRef(false);
  const baseTextRef = useRef('');
  const latestTranscriptRef = useRef('');
  const retryCountRef = useRef(0);
  const isStartingRef = useRef(false);
  /** What this session has said so far, and what of it is already in a text corrected by hand. */
  const heardRef = useRef<string[]>([]);
  const settledRef = useRef<string[]>([]);

  useEffect(() => {
    const SpeechRecognition =
      (window as WindowWithSpeech).SpeechRecognition ||
      (window as WindowWithSpeech).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsSupported(false);
    }
  }, []);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    isStartingRef.current = false;
    setIsListening(false);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        try {
          recognitionRef.current.abort();
        } catch {
          /* empty */
        }
      }
      recognitionRef.current = null;
    }
  }, []);

  /** Stops without waiting for the last words: where they would go is no longer there. */
  const cancelListening = useCallback(() => {
    if (recognitionRef.current) recognitionRef.current.onresult = null;
    stopListening();
  }, [stopListening]);

  /** Written by hand while it listens: what is said from now on goes after it. */
  const corrected = useCallback((text: string) => {
    baseTextRef.current = text.trim();
    latestTranscriptRef.current = text;
    settledRef.current = heardRef.current;
  }, []);

  const startSession = useCallback(
    (currentText = '') => {
      const SpeechRecognition =
        (window as WindowWithSpeech).SpeechRecognition ||
        (window as WindowWithSpeech).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        toast.error('Tu navegador no soporta reconocimiento de voz');
        return;
      }

      if (isStartingRef.current) return;
      isStartingRef.current = true;

      // Clean up any stale recognition instance first
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch {
          /* empty */
        }
        recognitionRef.current = null;
      }

      baseTextRef.current = currentText ? currentText.trim() : '';
      latestTranscriptRef.current = baseTextRef.current;
      shouldListenRef.current = true;
      retryCountRef.current = 0;

      const createAndStart = () => {
        try {
          const recognition = new SpeechRecognition();
          heardRef.current = [];
          settledRef.current = [];
          recognition.lang = lang;
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.maxAlternatives = 1;

          recognition.onstart = () => {
            isStartingRef.current = false;
            setIsListening(true);
          };

          recognition.onresult = (event: SpeechRecognitionEvent) => {
            const heard = Array.from(
              { length: event.results.length },
              (_, i) => event.results[i][0].transcript,
            );
            heardRef.current = heard;
            const sessionSpeech = heard
              .map((said, i) => {
                const before = settledRef.current[i];
                if (before === undefined) return said;
                return said.startsWith(before) ? said.slice(before.length) : '';
              })
              .join('')
              .trim();
            // Nothing new since it was corrected: it stays as it was written.
            if (!sessionSpeech && settledRef.current.length) return;

            const combined = baseTextRef.current
              ? `${baseTextRef.current} ${sessionSpeech}`
              : sessionSpeech;

            latestTranscriptRef.current = combined;

            if (onTranscript) {
              onTranscript(combined);
            }
          };

          recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
            // 'no-speech' happens when user pauses while thinking; do not stop or show error
            if (event.error === 'no-speech') {
              return;
            }

            if (event.error === 'aborted') {
              return;
            }

            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
              toast.error('Permiso de micrófono no concedido en el navegador');
              shouldListenRef.current = false;
              setIsListening(false);
              isStartingRef.current = false;
              return;
            }

            if (event.error === 'audio-capture') {
              toast.error('No se detecta micrófono disponible');
              shouldListenRef.current = false;
              setIsListening(false);
              isStartingRef.current = false;
              return;
            }

            if (event.error === 'network') {
              toast.error('Error de red al transcribir voz');
              shouldListenRef.current = false;
              setIsListening(false);
              isStartingRef.current = false;
              return;
            }

            console.warn('SpeechRecognition warning:', event.error);
          };

          recognition.onend = () => {
            isStartingRef.current = false;

            // The browser stopped on a silence timeout, not the user: restart without losing text.
            if (shouldListenRef.current) {
              baseTextRef.current = latestTranscriptRef.current
                ? latestTranscriptRef.current.trim()
                : '';

              if (retryCountRef.current < 8) {
                retryCountRef.current += 1;
                setTimeout(() => {
                  if (shouldListenRef.current) {
                    createAndStart();
                  }
                }, 150);
                return;
              }
            }

            setIsListening(false);
            shouldListenRef.current = false;
          };

          recognitionRef.current = recognition;
          recognition.start();
        } catch (err: unknown) {
          console.error(
            'SpeechRecognition start error:',
            err instanceof Error ? err.message : String(err),
          );
          isStartingRef.current = false;
          setIsListening(false);
          shouldListenRef.current = false;
        }
      };

      createAndStart();
    },
    [lang, onTranscript],
  );

  const toggleListening = useCallback(
    (currentText = '') => {
      if (isListening || shouldListenRef.current) {
        stopListening();
      } else {
        startSession(currentText);
      }
    },
    [isListening, startSession, stopListening],
  );

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      isStartingRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          /* empty */
        }
      }
    };
  }, []);

  return {
    isListening,
    isSupported,
    startListening: startSession,
    stopListening,
    cancelListening,
    corrected,
    toggleListening,
  };
}
