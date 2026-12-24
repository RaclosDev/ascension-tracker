import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { useSessionDraft } from '../hooks/useSessionDraft';

const auth = vi.hoisted(() => ({ user: { email: 'owner@test' } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import api from '../api/client';
import CoachCheckinPage from '../pages/CoachCheckinPage';
import { useCoachNotice } from '../components/dashboard/coachToday';
import { CheckinsSection } from '../components/coach/CheckinsSection';
import { CheckinTemplateEditor } from '../components/coach/CheckinTemplateEditor';
import type { CoachClient, MyCoach } from '../lib/coach/api';
import type { Checkin, ClientCheckin } from '../lib/coach/checkins';
import { shiftWeek, weekDate } from '../lib/coach/weeks';

const mockedApi = vi.mocked(api);
const link = {
  linkId: 'l1',
  permissions: { training: true },
  notes: null,
  since: `${shiftWeek(weekDate(), -7)}T10:00:00Z`,
} as unknown as CoachClient;
const coach = { name: 'Laura', email: 'laura@test', picture: null };

const checkin = (over: Partial<Checkin> = {}): Checkin => ({
  id: 'c1',
  linkId: 'l1',
  weekStart: '2026-11-02',
  weightAvg: 80.4,
  energy: 4,
  sleep: 3,
  trainingAdherence: 5,
  dietAdherence: 2,
  answers: [{ question: '¿Molestias?', answer: 'Rodilla' }],
  notes: 'Semana dura',
  coachReply: null,
  repliedAt: null,
  createdAt: '2026-11-03T10:00:00Z',
  updatedAt: '2026-11-03T10:00:00Z',
  ...over,
});

function wrap(
  ui: ReactNode,
  path = '/',
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
  }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/checkin/:linkId" element={ui} />
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  sessionStorage.clear();
  clearSessionDrafts();
  auth.user = { email: 'owner@test' };
});

describe('private session drafts', () => {
  const isText = (value: unknown): value is string => typeof value === 'string';

  it('switches accounts without exposing the previous draft in a mounted form', () => {
    const { result, rerender } = renderHook(() => useSessionDraft('one', '', isText));
    act(() => result.current.setValue('Privado'));
    auth.user = { email: 'other@test' };
    rerender();
    expect(result.current.value).toBe('');
    auth.user = { email: 'owner@test' };
    rerender();
    expect(result.current.value).toBe('Privado');
  });

  it('keeps an honest memory-only fallback and warns before leaving with unsent work', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage blocked');
    });
    const first = renderHook(() => useSessionDraft('offline', '', isText));
    act(() => first.result.current.setValue('Sin enviar'));
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    first.unmount();
    const restored = renderHook(() => useSessionDraft('offline', '', isText));
    expect(restored.result.current.value).toBe('Sin enviar');
    expect(restored.result.current.notice).toContain('no cierres la app');
    act(() => restored.result.current.clear());
    const afterClear = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterClear);
    expect(afterClear.defaultPrevented).toBe(false);
  });
});

describe('Check-ins del atleta', () => {
  it('needs every score before sending and sends the answers', async () => {
    const current: ClientCheckin = {
      linkId: 'l1',
      coach,
      weekStart: '2026-11-02',
      questions: ['¿Qué tal los entrenos?'],
      current: null,
    };
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/checkin') ? current : [],
    }));
    mockedApi.put.mockResolvedValue({ data: checkin() });
    wrap(<CoachCheckinPage />, '/checkin/l1');

    const send = await screen.findByRole('button', { name: 'Enviar seguimiento' });
    expect(send).toBeDisabled();
    for (const group of ['energy', 'sleep', 'trainingAdherence', 'dietAdherence']) {
      const radio = document.querySelector<HTMLInputElement>(`input[name="${group}"][value="4"]`);
      fireEvent.click(radio!);
    }
    fireEvent.change(screen.getByLabelText('¿Qué tal los entrenos?'), {
      target: { value: 'Bien' },
    });
    expect(send).toBeEnabled();
    fireEvent.click(send);

    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith('/coaching/coaches/l1/checkin', {
        energy: 4,
        sleep: 4,
        trainingAdherence: 4,
        dietAdherence: 4,
        answers: ['Bien'],
        notes: '',
        submissionStatus: 'FINAL',
      }),
    );
  });

  it('shows what was sent even if it cannot be read again, and keeps the switch in the draft', async () => {
    let reads = 0;
    mockedApi.get.mockImplementation(async (url: string) => {
      if (!url.endsWith('/checkin')) return { data: [] };
      if (reads++ > 1) throw new Error('500');
      return {
        data: {
          linkId: 'l1',
          coach,
          weekStart: '2026-11-02',
          questions: ['¿Qué tal?'],
          current: null,
        },
      };
    });
    mockedApi.put.mockResolvedValue({ data: checkin({ submissionStatus: 'FINAL' }) });
    const first = wrap(<CoachCheckinPage />, '/checkin/l1');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Aún me falta algo por hacer' }));
    first.unmount();

    wrap(<CoachCheckinPage />, '/checkin/l1');
    expect(
      await screen.findByRole('checkbox', { name: 'Aún me falta algo por hacer' }),
    ).toBeChecked();
    for (const group of ['energy', 'sleep', 'trainingAdherence', 'dietAdherence'])
      fireEvent.click(document.querySelector(`input[name="${group}"][value="4"]`)!);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar seguimiento' }));

    expect(await screen.findByText('Rodilla')).toBeInTheDocument();
    await waitFor(() => expect(reads).toBe(3));
    expect(screen.queryByRole('button', { name: 'Enviar seguimiento' })).toBeNull();
    expect(mockedApi.put).toHaveBeenCalledWith(
      '/coaching/coaches/l1/checkin',
      expect.objectContaining({ submissionStatus: 'PARTIAL' }),
    );
  });

  it('preserves the answered review and allows an appended update', async () => {
    const replied = checkin({ coachReply: 'Buen trabajo' });
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/checkin')
        ? {
            linkId: 'l1',
            coach,
            weekStart: '2026-11-02',
            questions: ['¿Molestias?'],
            current: replied,
          }
        : url.endsWith('/day-comments')
          ? [{ date: '2026-11-04', text: 'Hoy tocaba descansar' }]
          : [replied],
    }));
    wrap(<CoachCheckinPage />, '/checkin/l1');

    expect(await screen.findByText('Buen trabajo')).toBeInTheDocument();
    expect(await screen.findByText('Hoy tocaba descansar')).toBeInTheDocument();
    expect(mockedApi.get).toHaveBeenCalledWith('/coaching/coaches/l1/day-comments', {
      params: { from: '2026-10-26', to: '2026-11-08' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(screen.queryByText('Semanas anteriores')).toBeNull();
    // Sent: when, and no longer by when; and the reply comes before what was sent.
    expect(screen.getByText('Enviado · 3 nov')).toBeInTheDocument();
    const reply = screen.getByText('Buen trabajo');
    const answer = screen.getByText('Rodilla');
    expect(reply.compareDocumentPosition(answer)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('keeps the weeks before folded, a row each', async () => {
    const past = checkin({ id: 'c0', weekStart: '2026-10-26', coachReply: 'Seguimos' });
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/checkin')
        ? { linkId: 'l1', coach, weekStart: '2026-11-02', questions: [], current: checkin() }
        : url.endsWith('/day-comments')
          ? []
          : [past],
    }));
    wrap(<CoachCheckinPage />, '/checkin/l1');

    const row = (await screen.findByText('26 oct')).closest('details') as HTMLDetailsElement;
    expect(row.open).toBe(false);
    expect(within(row).getByText('Respondido')).toBeInTheDocument();
    expect(within(row).getByText('Seguimos')).not.toBeVisible();
  });

  it('tells of the reply to last week, opens on it and leaves it read, with this week below', async () => {
    localStorage.clear();
    const previous = checkin({
      id: 'c0',
      weekStart: '2026-10-26',
      coachReply: 'Seguimos',
      repliedAt: '2026-11-02T09:00:00Z',
    });
    mockedApi.put.mockResolvedValue({ data: {} });
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/checkin')
        ? { linkId: 'l1', coach, weekStart: '2026-11-02', questions: [], current: null, previous }
        : url.endsWith('/day-comments')
          ? []
          : [previous],
    }));
    const Notice = () => <p>{useCoachNotice({ linkId: 'l1', coach } as MyCoach)?.title}</p>;
    wrap(<Notice />);
    expect(await screen.findByText('Laura te ha respondido')).toBeInTheDocument();
    cleanup();

    wrap(<CoachCheckinPage />, '/checkin/l1');
    const reply = (await screen.findAllByText('Seguimos'))[0];
    expect(reply).toBeVisible();
    const send = screen.getByRole('button', { name: 'Enviar seguimiento' });
    expect(reply.compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(mockedApi.put).toHaveBeenCalledWith('/coaching/coaches/l1/reply-read', {
      repliedAt: previous.repliedAt,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    fireEvent.change(screen.getByLabelText('Tu respuesta'), { target: { value: 'Gracias' } });
    mockedApi.post.mockResolvedValue({ data: previous });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/coaching/coaches/l1/checkins/c0/updates',
        expect.objectContaining({ body: 'Gracias' }),
      ),
    );
    cleanup();

    // Read: Home goes back to the one of this week, and the reply stays in its week, to be answered.
    wrap(<Notice />);
    expect(await screen.findByText('Seguimiento pendiente')).toBeInTheDocument();
    cleanup();
    wrap(<CoachCheckinPage />, '/checkin/l1');
    const row = (await screen.findByText('26 oct')).closest('details') as HTMLDetailsElement;
    expect(row.open).toBe(false);
    expect(within(row).getByText('Responder')).toBeInTheDocument();
  });
});

describe('Check-ins en la ficha del entrenador', () => {
  it('shows a newly submitted check-in when reopening a client with a cached empty list', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 5 * 60 * 1000 } },
    });
    queryClient.setQueryData(['coach', 'client', 'l1', 'checkins'], []);
    mockedApi.get.mockResolvedValue({ data: [checkin()] });

    wrap(<CheckinsSection link={link} />, '/', queryClient);

    expect(await screen.findByText('Rodilla')).toBeInTheDocument();
  });

  it('keeps a reply to use again, and adds one to what is written', async () => {
    const kept = [{ id: 'r1', body: 'Sube 2,5 kg', createdAt: '2026-12-01T10:00:00Z' }];
    mockedApi.get.mockImplementation((url: string) =>
      Promise.resolve({ data: url === '/coach/saved-replies' ? kept : [checkin()] }),
    );
    mockedApi.post.mockImplementation((_url, body) =>
      Promise.resolve({ data: [{ id: 'r2', createdAt: '', ...(body as object) }, ...kept] }),
    );
    wrap(<CheckinsSection link={link} />);
    const box = await screen.findByLabelText('Tu respuesta');
    expect(mockedApi.get).not.toHaveBeenCalledWith('/coach/saved-replies', expect.anything());

    fireEvent.change(box, { target: { value: 'Buen trabajo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardadas' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar lo escrito' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/coach/saved-replies', { body: 'Buen trabajo' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Guardar lo escrito' })).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sube 2,5 kg' }));
    expect(box).toHaveValue('Buen trabajo\n\nSube 2,5 kg');
    expect(screen.getByRole('button', { name: 'Guardadas' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('shows scores, weight and answers and lets the coach reply', async () => {
    mockedApi.get.mockResolvedValue({ data: [checkin()] });
    mockedApi.put.mockResolvedValue({ data: checkin({ coachReply: 'Ánimo' }) });
    wrap(<CheckinsSection link={link} />);

    expect(await screen.findByText('Rodilla')).toBeInTheDocument();
    expect(screen.getAllByText(/80,4 kg/).length).toBeGreaterThan(0);
    expect(
      screen.getByText((_, el) => el?.tagName === 'DD' && el.textContent === '2/5'),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tu respuesta'), { target: { value: 'Ánimo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith('/coach/clients/l1/checkins/c1/reply', {
        reply: 'Ánimo',
        expectedUpdatedAt: checkin().updatedAt,
        edit: false,
      }),
    );
  });

  it('restores a reply draft, isolates accounts, and keeps it after a failed send', async () => {
    mockedApi.get.mockResolvedValue({ data: [checkin()] });
    mockedApi.put.mockRejectedValue(new Error('Sin conexión'));
    wrap(<CheckinsSection link={link} />);
    fireEvent.change(await screen.findByLabelText('Tu respuesta'), {
      target: { value: 'Conserva esta respuesta' },
    });
    expect(screen.getByText(/Borrador sin enviar/)).toBeInTheDocument();
    cleanup();
    auth.user = { email: 'other@test' };
    wrap(<CheckinsSection link={link} />);
    expect(await screen.findByLabelText('Tu respuesta')).toHaveValue('');
    cleanup();
    auth.user = { email: 'owner@test' };
    wrap(<CheckinsSection link={link} />);
    expect(await screen.findByLabelText('Tu respuesta')).toHaveValue('Conserva esta respuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    await waitFor(() => expect(mockedApi.put).toHaveBeenCalled());
    expect(await screen.findByLabelText('Tu respuesta')).toHaveValue('Conserva esta respuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Descartar borrador' }));
    expect(screen.getByLabelText('Tu respuesta')).toHaveValue('');
  });

  it('requires reviewing a changed check-in before sending a restored draft', async () => {
    mockedApi.get.mockResolvedValue({ data: [checkin()] });
    wrap(<CheckinsSection link={link} />);
    fireEvent.change(await screen.findByLabelText('Tu respuesta'), {
      target: { value: 'Sigue así' },
    });
    cleanup();
    mockedApi.get.mockResolvedValue({ data: [checkin({ updatedAt: '2026-11-04T10:00:00Z' })] });
    wrap(<CheckinsSection link={link} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('El atleta ha cambiado');
    expect(screen.getByRole('button', { name: 'Responder' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'He revisado los cambios' }));
    expect(screen.getByRole('button', { name: 'Responder' })).toBeEnabled();
  });

  it('keeps only the scores agreed for nutrition and restores the client draft', async () => {
    const current: ClientCheckin = {
      linkId: 'l1',
      coach,
      weekStart: '2026-11-02',
      questions: ['¿Hambre?'],
      current: null,
      scoreKeys: ['energy', 'sleep', 'dietAdherence'],
    };
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/checkin') ? current : [],
    }));
    mockedApi.put.mockResolvedValue({ data: checkin({ trainingAdherence: null }) });
    wrap(<CoachCheckinPage />, '/checkin/l1');
    fireEvent.change(await screen.findByLabelText('¿Hambre?'), { target: { value: 'Mejor' } });
    expect(document.querySelector('input[name="trainingAdherence"]')).toBeNull();
    for (const group of current.scoreKeys ?? [])
      fireEvent.click(
        document.querySelector<HTMLInputElement>(`input[name="${group}"][value="4"]`)!,
      );
    cleanup();
    wrap(<CoachCheckinPage />, '/checkin/l1');
    expect(await screen.findByLabelText('¿Hambre?')).toHaveValue('Mejor');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar seguimiento' }));
    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith('/coaching/coaches/l1/checkin', {
        energy: 4,
        sleep: 4,
        trainingAdherence: null,
        dietAdherence: 4,
        answers: ['Mejor'],
        notes: '',
        submissionStatus: 'FINAL',
      }),
    );
  });

  it('offers retry for a connection failure instead of claiming the relationship ended', async () => {
    mockedApi.get.mockRejectedValue(new Error('Sin red'));
    wrap(<CoachCheckinPage />, '/checkin/l1');
    expect((await screen.findAllByRole('button', { name: /Reintentar/ })).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/Ya no estás vinculado/)).toBeNull();
  });

  it('hides the reply form once answered and explains an empty list', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: [checkin({ coachReply: 'Hecho', weekStart: shiftWeek(weekDate(), -1) })],
    });
    wrap(<CheckinsSection link={link} />);
    // An answered week of the past stays folded until the coach opens it.
    fireEvent.click(await screen.findByRole('button', { name: /Respondido/ }));
    expect(await screen.findByText('Hecho')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Responder' })).toBeNull();
    cleanup();

    mockedApi.get.mockResolvedValueOnce({ data: [] });
    wrap(<CheckinsSection link={link} />);
    expect(await screen.findByText(/Sin enviar todavía/)).toBeInTheDocument();
  });

  it('shows the current week day by day and saves a comment on the session of a day', async () => {
    const monday = new Date(`${weekDate()}T10:00:00`).getTime();
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.includes('workouts/recent')
        ? [{ id: 'w1', name: 'Torso A', startedAt: monday, finishedAt: monday + 3600000 }]
        : url.includes('/comment')
          ? { text: '' }
          : [],
    }));
    mockedApi.put.mockResolvedValue({ data: null });
    wrap(<CheckinsSection link={link} />);

    expect(await screen.findByRole('heading', { name: 'Semana actual' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Torso A' })).toHaveAttribute(
      'href',
      '/entrenador/atletas/l1/entrenos/w1',
    );
    const mondayRow = screen.getByRole('link', { name: 'Torso A' }).closest('li') as HTMLElement;
    fireEvent.click(await within(mondayRow).findByRole('button', { name: 'Comentar el día' }));
    fireEvent.change(screen.getByLabelText('Comentario del día'), {
      target: { value: ' Buen ritmo ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith(expect.stringContaining('/workouts/w1/comment'), {
        text: 'Buen ritmo',
      }),
    );
  });

  it('offers one comment for a day with two sessions', async () => {
    const monday = new Date(`${weekDate()}T10:00:00`).getTime();
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.includes('workouts/recent')
        ? ['Torso A', 'Cardio'].map((name, i) => ({ id: `w${i}`, name, startedAt: monday + i }))
        : url.includes('/comment')
          ? { text: '' }
          : [],
    }));
    wrap(<CheckinsSection link={link} />);

    const row = (await screen.findByRole('link', { name: 'Cardio' })).closest('li') as HTMLElement;
    expect(await within(row).findAllByRole('button', { name: 'Comentar el día' })).toHaveLength(1);
  });

  it('keeps the weeks without a check-in in reach, the last five on the bar and the rest in «Más»', async () => {
    // jsdom answers media queries as a 1024px screen, where the bar holds one week less.
    const media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: false } as MediaQueryList);
    mockedApi.get.mockResolvedValue({ data: [] });
    wrap(<CheckinsSection link={link} />);
    media.mockRestore();

    const bar = await screen.findByRole('group', { name: 'Semana del seguimiento' });
    expect(within(bar).getAllByRole('button')).toHaveLength(5);
    fireEvent.click(within(bar).getAllByRole('button', { name: /Sin enviar/ })[0]);
    expect(await screen.findByRole('heading', { name: 'Semana del' })).toBeInTheDocument();
    expect(screen.getByText('Sin enviar')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Día a día' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Semanas anteriores' })).toHaveTextContent('Más');
    expect(screen.getAllByRole('menuitemradio', { hidden: true })).toHaveLength(3);
  });

  it('comments and clears a day without a session', async () => {
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.includes('day-comments') ? [{ date: weekDate(), text: 'Descansa bien' }] : [],
    }));
    mockedApi.put.mockResolvedValue({ data: null });
    mockedApi.delete.mockResolvedValue({ data: null });
    wrap(<CheckinsSection link={link} />);

    expect(await screen.findByText('Descansa bien')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Comentario del día'), {
      target: { value: 'Camina media hora' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith(
        expect.stringContaining(`/day-comments/${weekDate()}`),
        { text: 'Camina media hora' },
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    await waitFor(() =>
      expect(mockedApi.delete).toHaveBeenCalledWith(
        expect.stringContaining(`/day-comments/${weekDate()}`),
      ),
    );
  });

  it('edits the template questions and blocks blank ones', async () => {
    mockedApi.get.mockResolvedValue({ data: { questions: ['Una'], custom: false } });
    mockedApi.put.mockResolvedValue({ data: { questions: ['Una', 'Dos'], custom: true } });
    wrap(<CheckinTemplateEditor />);

    await screen.findByLabelText('Pregunta 1');
    fireEvent.click(screen.getByRole('button', { name: /Añadir pregunta/ }));
    const save = screen.getByRole('button', { name: 'Guardar preguntas' });
    expect(save).toBeDisabled();
    // Ready to write in: otherwise the space bar presses the button again.
    expect(screen.getByLabelText('Pregunta 2')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Pregunta 2'), { target: { value: 'Dos' } });
    fireEvent.click(save);

    await waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith('/coach/checkin-template', {
        questions: ['Una', 'Dos'],
      }),
    );
  });
});
