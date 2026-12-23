import { doseUnit } from '@/lib/workout/hold';
import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { Camera } from 'lucide-react';
import { Dialog, DialogContentFullScreen, DialogTitle } from '@/components/ui/dialog';
import { EQUIPMENT_OPTIONS, MUSCLE_OPTIONS } from '@/lib/workout/equipmentOptions';
import type { Equipment, Exercise, MuscleGroup } from '@/lib/workout/types';
import { Select } from '@/components/ui/select';
import { NameTaken, useNameTaken } from './NameTaken';
import '@/styles/workout-sheets.css';

/** What a set of it counts; it can only be chosen when it is made. */
type Measure = 'REPS' | 'SECONDS' | 'MINUTES';

export interface CreateExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    muscle: MuscleGroup;
    equipment: Equipment;
    gifUrl?: string;
    measure?: Measure;
  }) => void;
  initialData?: Exercise | null;
  initialName?: string;
  hiddenEquipments?: string[];
  isSubmitting?: boolean;
}

export function CreateExerciseModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  initialName,
  hiddenEquipments = [],
  isSubmitting = false,
}: CreateExerciseModalProps) {
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | ''>('');
  const [equipment, setEquipment] = useState<Equipment | ''>('');
  const [image, setImage] = useState<string | undefined>(undefined);
  /** Null while it follows the name and the muscle. */
  const [chosenMeasure, setChosenMeasure] = useState<Measure | null>(null);
  const guess = doseUnit({ exerciseId: '', exerciseName: name, muscle });
  // One that already shared its name can still be corrected without changing it.
  const taken =
    useNameTaken(name, initialData?.id) === 'own' && name.trim() !== initialData?.name.trim();
  const measure = chosenMeasure ?? (guess === 's' ? 'SECONDS' : guess ? 'MINUTES' : 'REPS');

  const imageGeneration = useRef(0);
  const imageReader = useRef<FileReader | null>(null);
  const cancelImage = () => {
    imageGeneration.current += 1;
    const reader = imageReader.current;
    imageReader.current = null;
    if (reader?.readyState === 1) reader.abort();
  };
  useLayoutEffect(() => cancelImage, [isOpen, initialData, initialName]);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setName(initialData.name);
        setMuscle(initialData.muscle);
        setEquipment(initialData.equipment);
        setImage(initialData.gifUrl);
      } else {
        setName(initialName || '');
        setMuscle('');
        setEquipment('');
        setChosenMeasure(null);
        setImage(undefined);
      }
    }
  }, [isOpen, initialData, initialName]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    cancelImage();
    const generation = imageGeneration.current;
    const reader = new FileReader();
    imageReader.current = reader;
    reader.onload = (event: ProgressEvent<FileReader>) => {
      if (generation !== imageGeneration.current) return;
      const img = new Image();
      img.onload = () => {
        if (generation !== imageGeneration.current) return;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        const MAX_WIDTH = 250;
        const MAX_HEIGHT = 250;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          setImage(dataUrl);
        }
      };
      if (event.target?.result) {
        img.src = event.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSubmit() {
    if (!name.trim() || !muscle || !equipment || taken) return;
    onSubmit({
      name: name.trim(),
      muscle,
      equipment,
      gifUrl: image,
      ...(!initialData && { measure }),
    });
  }

  const isEditMode = !!initialData;
  const availableEquipment = EQUIPMENT_OPTIONS.filter((eq) => !hiddenEquipments.includes(eq.id));

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContentFullScreen className="ex-create" aria-describedby={undefined}>
        <DialogTitle className="ex-create-title">
          {isEditMode ? 'Editar ejercicio' : 'Crear ejercicio'}
        </DialogTitle>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <div className="ex-create-head">
            <label className="ex-create-photo" data-filled={image ? true : undefined}>
              {image ? <img src={image} alt="" /> : <Camera size={24} aria-hidden="true" />}
              <span>{image ? 'Cambiar foto' : 'Foto'}</span>
              <input
                aria-label="Subir foto del ejercicio o máquina"
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
              />
            </label>
            <label>
              Nombre
              <input
                id="create-exercise-name"
                aria-label="Nombre del ejercicio"
                className="form-input"
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </label>
          </div>
          <NameTaken name={name} except={initialData?.id} />
          <div className="ex-create-pair">
            <label>
              Músculo
              <Select
                id="create-exercise-muscle"
                aria-label="Grupo muscular objetivo"
                className="form-input"
                value={muscle}
                onChange={(e) => setMuscle(e.target.value as MuscleGroup)}
              >
                <option value="" hidden>
                  Elige
                </option>
                {MUSCLE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Material
              <Select
                id="create-exercise-equipment"
                aria-label="Equipamiento necesario"
                className="form-input"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value as Equipment)}
              >
                <option value="" hidden>
                  Elige
                </option>
                {availableEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {!isEditMode && (
            <label>
              Se cuenta en
              <Select
                className="form-input"
                value={measure}
                onChange={(e) => setChosenMeasure(e.target.value as Measure)}
              >
                <option value="REPS">Repeticiones</option>
                <option value="SECONDS">Segundos</option>
                <option value="MINUTES">Minutos</option>
              </Select>
            </label>
          )}
          <button
            type="submit"
            disabled={!name.trim() || !muscle || !equipment || taken || isSubmitting}
            className="btn btn-primary ex-create-save"
          >
            {isEditMode ? 'Actualizar' : 'Guardar'}
          </button>
        </form>
      </DialogContentFullScreen>
    </Dialog>
  );
}
