/**
 * Cuando el service worker activa una versión nueva, la página tiene que recargarse para usarla.
 * Hacerlo en el acto se notaba: al volver a la app instalada tras publicar algo, se recargaba
 * delante del usuario y en mitad de un entreno (perdiendo, por ejemplo, qué ejercicios estaban
 * plegados). Ahora la recarga espera a que la app esté en segundo plano y sin entreno en curso.
 */
type VisibilityDoc = Pick<Document, 'visibilityState' | 'addEventListener'>;

export function createDeferredReload({
  isBusy,
  reload = () => window.location.reload(),
  doc = document,
}: {
  isBusy: () => boolean | Promise<boolean>;
  reload?: () => void;
  doc?: VisibilityDoc;
}): () => void {
  let pending = false;
  const tryReload = async () => {
    if (!pending || doc.visibilityState !== 'hidden') return;
    if (await isBusy()) return;
    if (!pending || doc.visibilityState !== 'hidden') return;
    pending = false;
    reload();
  };
  doc.addEventListener('visibilitychange', () => void tryReload());
  return () => {
    pending = true;
    void tryReload();
  };
}
