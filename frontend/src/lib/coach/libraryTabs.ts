export const LIBRARY_TABS = [
  {
    id: 'sesiones',
    label: 'Sesiones',
    create: 'Nueva sesión',
    to: '/entrenador/programas/nuevo?tipo=sesion',
    words: 'plantillas',
  },
  {
    id: 'semanas',
    label: 'Semanas',
    create: 'Nueva semana',
    to: '/entrenador/programas/nuevo?tipo=semana',
    words: 'plantillas',
  },
  {
    id: 'programas',
    label: 'Bloques',
    create: 'Nuevo bloque',
    to: '/entrenador/programas/nuevo',
    words: 'programas plantillas',
  },
  {
    id: 'nutricion',
    label: 'Nutrición',
    create: 'Nueva pauta',
    to: '/entrenador/pautas/nueva',
    words: 'pautas dietas plantillas',
  },
  {
    id: 'recetas',
    label: 'Recetas',
    create: 'Nueva receta',
    to: '/entrenador/recetas?nueva=1',
    words: '',
  },
] as const;

/** A dietitian's library holds diets and recipes only: no empty training shelves. */
export const libraryTabs = (training: boolean) => (training ? LIBRARY_TABS : LIBRARY_TABS.slice(3));
