import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TrackingNavigation } from '../components/tracking/TrackingNavigation';

it('leaves out the photos only when the server is known not to keep them', () => {
  const shown = (settings?: object) => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    if (settings) client.setQueryData(['settings'], settings);
    const view = render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <TrackingNavigation />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const links = screen.getAllByRole('link').map((link) => link.textContent);
    view.unmount();
    return links;
  };
  expect(shown({ photosAvailable: false })).toEqual(['Semanal', 'Pasos', 'Peso']);
  expect(shown({ photosAvailable: true })).toContain('Fotos');
  // From a server that does not say.
  expect(shown({ kcal: 2000 })).toContain('Fotos');
});
