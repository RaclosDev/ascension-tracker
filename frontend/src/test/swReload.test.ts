import { describe, expect, it, vi } from 'vitest';
import { createDeferredReload } from '../lib/swReload';

function fakeDoc(state: DocumentVisibilityState) {
  const target = new EventTarget();
  const doc = {
    visibilityState: state,
    addEventListener: target.addEventListener.bind(target),
  } as unknown as Pick<Document, 'visibilityState' | 'addEventListener'> & {
    visibilityState: DocumentVisibilityState;
  };
  const set = (next: DocumentVisibilityState) => {
    (doc as { visibilityState: DocumentVisibilityState }).visibilityState = next;
    target.dispatchEvent(new Event('visibilitychange'));
  };
  return { doc, set };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('recarga por versión nueva', () => {
  it('no recarga mientras la app está a la vista', async () => {
    const { doc } = fakeDoc('visible');
    const reload = vi.fn();
    createDeferredReload({ isBusy: () => false, reload, doc })();
    await flush();
    expect(reload).not.toHaveBeenCalled();
  });

  it('recarga al pasar a segundo plano si no hay entreno', async () => {
    const { doc, set } = fakeDoc('visible');
    const reload = vi.fn();
    createDeferredReload({ isBusy: () => false, reload, doc })();
    set('hidden');
    await flush();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('espera a que termine el entreno', async () => {
    const { doc, set } = fakeDoc('visible');
    const reload = vi.fn();
    let training = true;
    createDeferredReload({ isBusy: () => training, reload, doc })();
    set('hidden');
    await flush();
    expect(reload).not.toHaveBeenCalled();
    set('visible');
    training = false;
    set('hidden');
    await flush();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('sin versión nueva nunca recarga', async () => {
    const { doc, set } = fakeDoc('visible');
    const reload = vi.fn();
    createDeferredReload({ isBusy: () => false, reload, doc });
    set('hidden');
    await flush();
    expect(reload).not.toHaveBeenCalled();
  });
});
