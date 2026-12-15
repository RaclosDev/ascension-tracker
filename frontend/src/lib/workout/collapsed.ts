/**
 * Qué ejercicios del entreno en curso están plegados. Vivía solo en memoria: si la app se
 * recargaba al volver a ella (el móvil la cierra tras unos minutos en segundo plano), todo
 * volvía desplegado. Se guarda ligado al entreno (su hora de inicio) y se borra con el siguiente.
 */
const KEY = 'ascension:workout-collapsed';

type Saved = { startedAt: number; rows: Record<string, boolean> };

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function readCollapsed(startedAt: number | undefined, rowId: string): boolean | undefined {
  if (startedAt == null) return undefined;
  const saved = read();
  return saved?.startedAt === startedAt ? saved.rows[rowId] : undefined;
}

export function writeCollapsed(startedAt: number | undefined, rowId: string, value: boolean) {
  if (startedAt == null) return;
  const saved = read();
  const rows = saved?.startedAt === startedAt ? saved.rows : {};
  try {
    localStorage.setItem(KEY, JSON.stringify({ startedAt, rows: { ...rows, [rowId]: value } }));
  } catch {
    /* sin almacenamiento: solo dura esta visita */
  }
}
