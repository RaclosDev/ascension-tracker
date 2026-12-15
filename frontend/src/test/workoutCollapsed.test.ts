import { beforeEach, describe, expect, it } from 'vitest';
import { readCollapsed, writeCollapsed } from '../lib/workout/collapsed';

describe('ejercicios plegados del entreno en curso', () => {
  beforeEach(() => localStorage.clear());

  it('se recuerdan tras recargar', () => {
    writeCollapsed(1000, 'fila-1', true);
    expect(readCollapsed(1000, 'fila-1')).toBe(true);
    expect(readCollapsed(1000, 'fila-2')).toBeUndefined();
  });

  it('un entreno nuevo empieza limpio', () => {
    writeCollapsed(1000, 'fila-1', true);
    expect(readCollapsed(2000, 'fila-1')).toBeUndefined();
    writeCollapsed(2000, 'fila-9', false);
    expect(readCollapsed(1000, 'fila-1')).toBeUndefined();
  });

  it('fuera de un entreno no guarda nada', () => {
    writeCollapsed(undefined, 'fila-1', true);
    expect(readCollapsed(undefined, 'fila-1')).toBeUndefined();
  });
});
