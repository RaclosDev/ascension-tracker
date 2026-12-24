import { createElement, lazy, useState, type ComponentType } from 'react';
import { serverReachable } from './chunkRecovery';

/**
 * Checks whether an error is caused by a deployment chunk mismatch,
 * network failure during dynamic import, MIME type mismatch, or
 * stale minified chunk default export mismatch.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    // A bare "failed to fetch" or "text/html" is any failed API call, not a stale chunk.
    msg.includes('mime type') ||
    msg.includes('dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('importing module script failed') ||
    msg.includes('module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('failed to load module script') ||
    msg.includes('loading chunk') ||
    msg.includes('load chunk') ||
    msg.includes('unable to preload') ||
    msg.includes('_result.default') ||
    msg.includes("reading 'default'") ||
    msg.includes('missing default export') ||
    msg.includes('invalid module')
  );
}

export function clearChunkReloadLocks(): void {
  try {
    for (const key of [
      'ascension_chunk_reload_lock',
      'ascension_global_chunk_reload_at',
      'ascension_eb_reload_lock',
    ])
      sessionStorage.removeItem(key);
  } catch {
    // Restricted storage must not prevent rendering or manual recovery.
  }
}

export function claimChunkReload(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, 'true');
    return true;
  } catch {
    // Without a persistent lock, automatic reload could loop indefinitely.
    return false;
  }
}

/** Un cargador que recuerda el módulo que ya llegó, para que lazyWithRetry lo pinte sin espera. */
export type Loader<T> = (() => Promise<T>) & { loaded?: T };

export function remembered<T>(factory: () => Promise<T>): Loader<T> {
  const load: Loader<T> = () =>
    factory().then((module) => {
      load.loaded = module;
      return module;
    });
  return load;
}

/** Screens whose code did not arrive: React keeps a failed import for ever unless it is made again. */
const failed = new Set<() => void>();

/** Lets the screens that failed to download be tried again (retry button, another screen, network back). */
export function resetFailedChunks(): void {
  for (const reset of failed) reset();
  failed.clear();
}

export function lazyWithRetry<P extends object>(
  factory: Loader<{ default: ComponentType<P> }>,
  /** Part of a screen in use, such as the camera: reloading by itself would lose what is around it. */
  { piece = false } = {},
): ComponentType<P> {
  const load = async () => {
    const sessionKey = 'ascension_chunk_reload_lock';

    try {
      const component = await factory();
      if (
        !component ||
        typeof component !== 'object' ||
        !('default' in component) ||
        !component.default
      ) {
        throw new Error('Failed to load component chunk: invalid module or missing default export');
      }
      clearChunkReloadLocks();
      return component;
    } catch (error: unknown) {
      // Without a network a reload gets nothing new and would lose what is open: the screen says so.
      if (
        !piece &&
        isChunkLoadError(error) &&
        (await serverReachable()) &&
        claimChunkReload(sessionKey)
      ) {
        // Never delete all Cache Storage entries here: that includes Workbox's
        // precache and can destroy the only offline app shell.
        window.location.reload();
        return new Promise<{ default: ComponentType<P> }>(() => {});
      }
      failed.add(() => {
        current = make() as unknown as ComponentType<P>;
      });
      throw error;
    }
  };
  const make = () =>
    lazy(() => {
      const ready = factory.loaded;
      if (!ready?.default) return load();
      // Con el código ya descargado, una promesa normal haría aparecer un instante el esqueleto de la
      // espera; React da por resuelto en el acto un `then` que responde en el acto.
      return {
        then: (resolve: (module: typeof ready) => void) => resolve(ready),
      } as unknown as ReturnType<typeof load>;
    });
  let current: ComponentType<P> = make() as unknown as ComponentType<P>;

  return function Chunk(props: P) {
    // The same one for as long as this screen is mounted; a retry mounts it again.
    const [Screen] = useState(() => current);
    return createElement(Screen, props);
  };
}
