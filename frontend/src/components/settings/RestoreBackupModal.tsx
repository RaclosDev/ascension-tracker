import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  Dumbbell,
  Utensils,
  Scale,
  Footprints,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { restoreUserData, UserDataRestoreSummary } from '@/api/client';
import { isReauthCancelled } from '../../auth/reauthRequest';
import { useBackCloses } from '../../hooks/use-back-closes';
import { parseBackupPreview, type BackupPreview } from '../../utils/backupPreview';

interface RestoreBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RestoreBackupModal({ isOpen, onClose }: RestoreBackupModalProps) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoreMode, setRestoreMode] = useState<'OVERWRITE' | 'MERGE'>('MERGE');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<FileReader | null>(null);

  useBackCloses(isOpen);

  const cancelPendingRead = () => {
    const reader = readerRef.current;
    readerRef.current = null;
    if (reader?.readyState === 1) reader.abort();
  };

  useLayoutEffect(() => {
    return cancelPendingRead;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    modalRef.current?.querySelector('button')?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setPreview(null);
      setFileName(null);
      setError(null);
      setConfirmOverwrite(false);
      setIsLoading(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const currentFocusables = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (currentFocusables.length === 0) return;
        const first = currentFocusables[0];
        const last = currentFocusables[currentFocusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  const processFile = (file: File) => {
    if (isLoading || !isOpen) return;
    cancelPendingRead();
    setPreview(null);
    setConfirmOverwrite(false);
    setError(null);
    setFileName(file.name);

    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Por favor selecciona un archivo con extensión .json');
      return;
    }

    const reader = new FileReader();
    readerRef.current = reader;
    reader.onload = (e) => {
      if (readerRef.current !== reader) return;
      readerRef.current = null;
      try {
        const text = e.target?.result;
        if (typeof text !== 'string') throw new Error('No se pudo leer el contenido del archivo.');
        const read = parseBackupPreview(text);
        if (read.isEmpty) throw new Error('Esta copia está vacía: no hay nada que restaurar.');
        setPreview(read);
      } catch (error) {
        setError(
          error instanceof Error && !(error instanceof SyntaxError)
            ? error.message
            : 'Error al leer el archivo. Asegúrate de que no esté dañado.',
        );
      }
    };

    reader.onerror = () => {
      if (readerRef.current !== reader) return;
      readerRef.current = null;
      setError('Error al leer el archivo desde el disco.');
    };

    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  const handleConfirmRestore = async () => {
    if (!preview || !preview.rawPayload) return;

    if (restoreMode === 'OVERWRITE' && !confirmOverwrite) {
      setError('Debes confirmar que comprendes que los datos actuales serán reemplazados.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const summary: UserDataRestoreSummary = await restoreUserData(
        preview.rawPayload,
        restoreMode,
      );
      toast.success(
        `Copia de seguridad restaurada: ${summary.workoutsRestored} entrenamientos, ${summary.foodLogsRestored} registros de comida`,
      );

      // Invalidate all React Query caches so all pages refresh with restored data
      await queryClient.invalidateQueries();

      onClose();
    } catch (err: unknown) {
      if (isReauthCancelled(err)) return;
      const errorMsg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message ||
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Error al restaurar la copia de seguridad. Comprueba la conexión o el archivo.';
      setError(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const otherAccount =
    preview?.userEmail && user && preview.userEmail.toLowerCase() !== user.email.toLowerCase()
      ? preview.userEmail
      : null;

  return (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-modal-title"
    >
      <div
        ref={modalRef}
        className="card w-full max-w-xl max-h-[90vh] flex flex-col p-6 overflow-hidden rounded-2xl border border-white/10 shadow-2xl bg-neutral-900"
        style={{ background: 'var(--bg-card)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <UploadCloud
              className="w-5 h-5 text-primary"
              style={{ color: 'var(--color-primary)' }}
            />
            <h2 id="restore-modal-title" className="text-lg font-bold text-white">
              Restaurar copia de seguridad
            </h2>
          </div>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="close-btn"
            aria-label="Cerrar modal de restauración"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {!preview ? (
            <div>
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                role="button"
                tabIndex={0}
                aria-label="Seleccionar archivo"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-[color,background-color,border-color,opacity,transform,filter] duration-200 ${
                  isDragging
                    ? 'border-primary bg-primary/10'
                    : 'border-white/20 hover:border-white/40 hover:bg-white/5'
                }`}
                style={{
                  borderColor: isDragging ? 'var(--color-primary)' : undefined,
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleFileInputChange}
                  aria-label="Seleccionar archivo de copia de seguridad JSON"
                />
                <FileText className="w-12 h-12 mx-auto mb-3 text-neutral-400" />
                <p className="font-semibold text-white mb-1">Elige tu copia de seguridad</p>
                <span className="inline-block px-3 py-1 text-xs rounded-full bg-white/5 text-neutral-300 border border-white/10">
                  El archivo se llama ascension-backup-….json
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* File Info */}
              <div className="flex flex-wrap items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[var(--accent-primary-light)] shrink-0" />
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-sm font-medium text-white">{fileName}</p>
                    <p className="text-xs text-neutral-400">
                      Copia creada:{' '}
                      {preview.exportedAt
                        ? new Date(preview.exportedAt).toLocaleDateString()
                        : 'Desconocida'}{' '}
                      · Versión {preview.version}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    cancelPendingRead();
                    setConfirmOverwrite(false);
                    setPreview(null);
                    setFileName(null);
                    setError(null);
                  }}
                  disabled={isLoading}
                  className="min-h-11 shrink-0 px-2 text-xs text-neutral-400 hover:text-white underline"
                >
                  Cambiar archivo
                </button>
              </div>

              {otherAccount && (
                <div
                  role="alert"
                  className="flex items-start gap-2 restore-danger restore-danger-title p-3 rounded-xl border text-sm"
                >
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words">
                    Esta copia es de otra cuenta: {otherAccount}
                  </span>
                </div>
              )}

              {/* Data Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                  <Dumbbell
                    className="w-4 h-4 mx-auto mb-1 text-primary"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <p className="text-base font-bold text-white">{preview.workoutsCount}</p>
                  <p className="text-xs text-neutral-400">Entrenos</p>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                  <Utensils
                    className="w-4 h-4 mx-auto mb-1 text-primary"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <p className="text-base font-bold text-white">{preview.foodLogsCount}</p>
                  <p className="text-xs text-neutral-400">Comidas</p>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                  <Scale
                    className="w-4 h-4 mx-auto mb-1 text-primary"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <p className="text-base font-bold text-white">{preview.weightEntriesCount}</p>
                  <p className="text-xs text-neutral-400">Pesos</p>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                  <Footprints
                    className="w-4 h-4 mx-auto mb-1 text-primary"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <p className="text-base font-bold text-white">{preview.stepsEntriesCount}</p>
                  <p className="text-xs text-neutral-400">Pasos</p>
                </div>
              </div>

              {/* Additional Entities Details */}
              <div className="p-3 rounded-xl bg-white/5 border border-white/5 text-xs text-neutral-300 space-y-1">
                <div className="flex justify-between">
                  <span>Ejercicios personalizados:</span>
                  <span className="font-semibold text-white">{preview.customExercisesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Plantillas de entreno:</span>
                  <span className="font-semibold text-white">{preview.workoutTemplatesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Recetas guardadas:</span>
                  <span className="font-semibold text-white">{preview.recipesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Ajustes y métricas corporales:</span>
                  <span className="font-semibold text-white">
                    {preview.hasSettings ? 'Incluidos' : 'No disponibles'}
                  </span>
                </div>
              </div>

              {/* Mode Selection */}
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
                <p className="text-sm font-semibold text-white">
                  ¿Qué hacemos con lo que ya tienes?
                </p>
                <div className="space-y-2">
                  <label className="flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors border-white/10 hover:border-white/30 bg-[var(--bg-secondary)]">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="MERGE"
                      checked={restoreMode === 'MERGE'}
                      onChange={() => setRestoreMode('MERGE')}
                      className="mt-1"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">
                        Combinar con lo que tengo (Recomendado)
                      </p>
                      <p className="text-xs text-neutral-400">
                        Conserva tus datos actuales y añade los registros de la copia que no existan
                        previamente.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors border-white/10 hover:border-white/30 bg-[var(--bg-secondary)]">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="OVERWRITE"
                      checked={restoreMode === 'OVERWRITE'}
                      onChange={() => setRestoreMode('OVERWRITE')}
                      className="mt-1"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Reemplazarlo todo</p>
                      <p className="text-xs text-neutral-400">
                        Quita lo que tienes ahora y deja tus entrenos, comidas, medidas y ajustes
                        como en la copia. Los comentarios de tu entrenador se conservan.
                      </p>
                    </div>
                  </label>
                </div>

                {/* Overwrite Confirmation Checkbox */}
                {restoreMode === 'OVERWRITE' && (
                  <div className="restore-danger p-3 rounded-lg border text-xs mt-2 space-y-2">
                    <div className="restore-danger-title flex items-center gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Se borra lo que tienes ahora
                    </div>
                    <p>
                      Lo que hayas registrado después de la copia se pierde y no se puede recuperar.
                    </p>
                    <label className="flex items-center gap-2 cursor-pointer min-h-11 font-medium">
                      <input
                        type="checkbox"
                        checked={confirmOverwrite}
                        onChange={(e) => setConfirmOverwrite(e.target.checked)}
                        className="rounded"
                      />
                      Entiendo que se reemplazan mis datos actuales
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Out of what scrolls: on a phone it was left below, out of sight. */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 restore-danger restore-danger-title mb-4 p-3 rounded-xl border text-sm shrink-0"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <span className="min-w-0">{error}</span>
          </div>
        )}

        {/* Footer */}
        <div className="pt-4 border-t border-white/10 flex justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="btn btn-secondary px-4 py-2"
          >
            Cancelar
          </button>
          {preview && (
            <button
              type="button"
              onClick={handleConfirmRestore}
              disabled={isLoading || (restoreMode === 'OVERWRITE' && !confirmOverwrite)}
              aria-busy={isLoading}
              aria-label={
                isLoading
                  ? 'Restaurando copia de seguridad en curso'
                  : 'Confirmar restauración de copia'
              }
              className="btn btn-primary px-5 py-2 flex items-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Restaurando datos…</span>
                </>
              ) : (
                <span>Confirmar restauración</span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
