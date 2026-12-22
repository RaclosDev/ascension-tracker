import { afterEach, describe, expect, it, vi } from 'vitest';
import { uid } from './utils';

describe('uid', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sin randomUUID sigue dando identificadores únicos que el servidor acepta', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });

    const ids = Array.from({ length: 200 }, () => uid());

    expect(new Set(ids).size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^id_[0-9a-f]{32}$/);
  });
});
