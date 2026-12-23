import { confirmAction } from '../lib/confirmation';
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn().mockResolvedValue(true) }));
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { chooseOption } from './selectMenu';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock('../lib/progressPhotos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/progressPhotos')>()),
  compressPhoto: vi.fn(async () => new Blob(['x'], { type: 'image/webp' })),
}));

import api from '../api/client';
import ProgressPhotosSection from '../components/photos/ProgressPhotosSection';
import { PhotoGallery } from '../components/photos/PhotoGallery';
import {
  fitWithin,
  forgetPhotoUrl,
  groupByDay,
  signedUrlExpiry,
  stablePhotoUrl,
  type ProgressPhoto,
} from '../lib/progressPhotos';

const mockedApi = vi.mocked(api);

const photo = (over: Partial<ProgressPhoto> = {}): ProgressPhoto => ({
  id: 'p1',
  pose: 'FRONT',
  takenOn: '2026-11-02',
  url: 'https://photos.test/p1.webp',
  sizeBytes: 250000,
  createdAt: '2026-11-02T10:00:00Z',
  ...over,
});

function wrap(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('fitWithin', () => {
  it('shrinks the longest side to 1600 and never enlarges', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('groupByDay', () => {
  it('groups by day keeping front, side and back in order', () => {
    const days = groupByDay([
      photo({ id: 'b', pose: 'BACK' }),
      photo({ id: 'f', pose: 'FRONT' }),
      photo({ id: 'old', takenOn: '2026-10-01' }),
    ]);
    expect(days.map((d) => d.takenOn)).toEqual(['2026-11-02', '2026-10-01']);
    expect(days[0].photos.map((p) => p.id)).toEqual(['f', 'b']);
  });
});

describe('Fotos de progreso del atleta', () => {
  it('shows no card when the server has no photo storage', async () => {
    mockedApi.get.mockResolvedValue({ data: { enabled: false, photos: [] } });
    wrap(<ProgressPhotosSection />);
    await waitFor(() => expect(mockedApi.get).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Fotos de progreso')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Añadir foto' })).toBeNull();
  });

  it('uploads the shrunk photo with the chosen pose and date', async () => {
    mockedApi.get.mockResolvedValue({ data: { enabled: true, photos: [] } });
    mockedApi.post.mockResolvedValue({ data: photo() });
    wrap(<ProgressPhotosSection />);

    fireEvent.click(await screen.findByRole('button', { name: 'Perfil' }));
    const file = new File(['raw'], 'IMG_0001.HEIC', { type: 'image/heic' });
    fireEvent.change(screen.getByLabelText('Elegir foto de progreso'), {
      target: { files: [file] },
    });

    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled());
    const [url, form] = mockedApi.post.mock.calls[0] as [string, FormData];
    expect(url).toBe('/progress-photos');
    expect(form.get('pose')).toBe('SIDE');
    expect(form.get('takenOn')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((form.get('file') as File).name).toBe('photo.webp');
  });

  it('asks before deleting a photo', async () => {
    mockedApi.get.mockResolvedValue({ data: { enabled: true, photos: [photo()] } });
    mockedApi.delete.mockResolvedValue({ data: null });
    const confirm = vi
      .mocked(confirmAction)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    wrap(<ProgressPhotosSection />);

    const button = await screen.findByRole('button', { name: /Borrar foto: Frente/ });
    fireEvent.click(button);
    expect(mockedApi.delete).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith('/progress-photos/p1'));
    confirm.mockRestore();
  });
});

describe('PhotoGallery', () => {
  it('is read-only without a delete handler', () => {
    render(<PhotoGallery photos={[photo()]} />);
    expect(screen.getByRole('img', { name: /Frente, 2 de noviembre 2026/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Borrar/ })).toBeNull();
  });

  it('puts a photo beside the first of its pose, and either side can be another day', async () => {
    const shot = (id: string, takenOn: string, pose: 'FRONT' | 'BACK' = 'FRONT') => ({
      ...photo(),
      id,
      takenOn,
      pose,
    });
    render(
      <PhotoGallery
        photos={[
          shot('c', '2026-11-02'),
          shot('x', '2026-10-01', 'BACK'),
          shot('b', '2026-10-01'),
          shot('a', '2026-09-01'),
        ]}
      />,
    );
    // Only one of the back: nothing to set it against.
    fireEvent.click(screen.getByRole('button', { name: /Espalda/ }));
    const alone = await screen.findByRole('dialog', {}, { timeout: 10000 });
    expect(within(alone).queryByRole('button', { name: 'Comparar' })).toBeNull();
    fireEvent.click(within(alone).getByRole('button', { name: 'Cerrar' }));

    fireEvent.click(screen.getByRole('button', { name: /Frente, 2 de noviembre/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Frente' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Comparar' }));
    const seen = () =>
      within(dialog)
        .getAllByRole('img')
        .map((img) => (img as HTMLImageElement).alt);
    expect(seen()).toEqual(['Frente, 1 sep 2026', 'Frente, 2 nov 2026']);
    chooseOption(within(dialog).getByRole('button', { name: 'Fecha de la izquierda' }), 'b');
    expect(seen()).toEqual(['Frente, 1 oct 2026', 'Frente, 2 nov 2026']);
  });
});

describe('signed photo addresses', () => {
  const signed = (date: string, id = 's1') =>
    `https://r2.test/${id}.webp?X-Amz-Date=${date}&X-Amz-Expires=900&X-Amz-Signature=${date}`;
  const at = (iso: string) => Date.parse(iso);

  it('reads when a signature expires', () => {
    expect(signedUrlExpiry(signed('20261214T100000Z'))).toBe(at('2026-12-14T10:15:00Z'));
    expect(signedUrlExpiry('https://photos.test/p1.webp')).toBeNull();
    expect(signedUrlExpiry('not a url')).toBeNull();
  });

  it('keeps painting the address in use while its signature lasts', () => {
    const first = signed('20261214T100000Z');
    expect(stablePhotoUrl({ id: 's1', url: first }, at('2026-12-14T10:00:05Z'))).toBe(first);
    // The list was refetched 12 minutes later with a new signature: same photo, same address.
    const second = signed('20261214T101200Z');
    expect(stablePhotoUrl({ id: 's1', url: second }, at('2026-12-14T10:12:00Z'))).toBe(first);
    // With less than a minute left, the new one takes over.
    expect(stablePhotoUrl({ id: 's1', url: second }, at('2026-12-14T10:14:30Z'))).toBe(second);
  });

  it('takes the fresh address once the kept one is forgotten', () => {
    const first = signed('20261214T100000Z', 's2');
    const second = signed('20261214T100500Z', 's2');
    stablePhotoUrl({ id: 's2', url: first }, at('2026-12-14T10:00:00Z'));
    forgetPhotoUrl('s2');
    expect(stablePhotoUrl({ id: 's2', url: second }, at('2026-12-14T10:05:00Z'))).toBe(second);
  });
});
