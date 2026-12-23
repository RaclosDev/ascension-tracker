import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useAudience } from './audience';

const at = (path: string) =>
  renderHook(() => useAudience(true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    ),
  }).result.current;

describe('who the landing talks to', () => {
  it('comes from the address, with or without a slash at the end', () => {
    expect(at('/')).toBe('athlete');
    expect(at('/entrenadores')).toBe('coach');
    expect(at('/entrenadores/')).toBe('coach');
  });
});
