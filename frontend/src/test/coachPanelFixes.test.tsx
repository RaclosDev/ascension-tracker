import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import toast from 'react-hot-toast';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn(async () => true) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/coach/tour/CoachTourWelcome', () => ({ default: () => null }));

import api from '../api/client';
import { ApplyDialog } from '../components/coach/ApplyDialog';
import { CheckinsSection } from '../components/coach/CheckinsSection';
import { CheckinTemplateEditor } from '../components/coach/CheckinTemplateEditor';
import { CoachHomeBoard } from '../components/coach/CoachHomeBoard';
import { InviteDialog } from '../components/coach/CoachInvitations';
import { LibraryItemFields } from '../components/coach/LibraryItemFields';
import { ProfessionalSettingsEditor } from '../components/coach/ProfessionalSettingsEditor';
import { ProgramSessions } from '../components/coach/ProgramSessions';
import { RosterInspector } from '../components/coach/RosterInspector';
import { cleanTags, defaultItem, programShelf } from '../lib/coach/library';
import { useKeepReviewsWalk, useWalk } from '../lib/coach/rosterWalk';
import { emptySetup } from '../lib/coach/setup';
import { defaultSchedule } from '../lib/coach/coachSchedule';
import { setClientTerm } from '../lib/coach/who';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import type { CoachRow } from '../lib/coach/workspace';
import CoachClientsPage from '../pages/CoachClientsPage';
import CoachNutritionTemplateEditorPage from '../pages/CoachNutritionTemplateEditorPage';
import CoachPlanningPage from '../pages/CoachPlanningPage';
import CoachProgramEditorPage from '../pages/CoachProgramEditorPage';
import CoachRecipesPage from '../pages/CoachRecipesPage';
import { matchesText } from '../utils/searchHelper';
import { chooseOption } from './selectMenu';

const mocked = vi.mocked(api);
const settings = {
  displayName: 'Coach',
  presentation: '',
  showAccountPhoto: true,
  services: { training: false, nutrition: true, progress: true },
  specialty: 'WEIGHT_LOSS',
  clientTerm: 'ATLETA',
  prefill: false,
  review: { ...defaultSchedule(), day: 3 },
  version: 0,
};
const link = (linkId: string, name: string) => ({
  linkId,
  client: { name, email: `${linkId}@test`, picture: null },
  since: '2026-11-01T10:00:00Z',
  permissions: {
    training: true,
    nutrition: true,
    body: true,
    editTraining: true,
    editNutrition: true,
  },
  setup: { ...emptySetup(), reviewed: true },
});
const status = (linkId: string, over: object = {}) => ({
  linkId,
  level: 'GREEN',
  lastActivity: '2026-12-20',
  pendingReplies: 0,
  weightChange: null,
  signals: [],
  ...over,
});
const people = [link('a', 'Ana'), link('b', 'Bea'), link('c', 'Carla')];
/** What each address answers; an Error is thrown. */
let answers: Record<string, unknown>;

function wrap(ui: ReactNode, path = '/') {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrenador/programas/:programId" element={<CoachProgramEditorPage />} />
          <Route
            path="/entrenador/pautas/:templateId"
            element={<CoachNutritionTemplateEditorPage />}
          />
          <Route path="/entrenador/recetas" element={<CoachRecipesPage />} />
          <Route path="/entrenador/planificacion" element={<p>Biblioteca</p>} />
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const refused = (state: number, message: string) =>
  Object.assign(new Error('refused'), {
    isAxiosError: true,
    response: { status: state, data: { message } },
  });

beforeEach(() => {
  setWorkoutAccountIdentity('coach@test');
  answers = {
    '/coach/clients': people,
    '/coach/settings': settings,
    '/coach/profile': { coach: true },
  };
  mocked.get.mockImplementation(async (url) => {
    const answer = answers[url] ?? (url === '/coach/clients/week' ? { rows: [] } : []);
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  sessionStorage.clear();
  clearSessionDrafts();
});

describe('Invitar', () => {
  const open = async () => {
    mocked.post.mockResolvedValue({ data: { token: 'b'.repeat(43) } });
    wrap(<InviteDialog open onOpenChange={() => undefined} />);
    return screen.findByRole('button', { name: 'Crear enlace de invitación' });
  };

  it('asks the next one for the same as the first: the services of the coach', async () => {
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole('button', { name: /^Invitar a otro/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear enlace de invitación' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(2));
    const [first, second] = mocked.post.mock.calls.map(([, body]) => body);
    expect(second).toEqual(first);
    expect(second).toMatchObject({
      permissions: { training: false, nutrition: true, body: true },
      setup: { services: settings.services },
      reviewDay: 3,
    });
  });

  it('unfolds the options when a box inside them is wrong', async () => {
    const create = await open();
    const more = screen.getByText('Más opciones').closest('details')!;
    fireEvent.click(screen.getByLabelText(/Yo ahora/));
    fireEvent.change(screen.getByLabelText('Edad'), { target: { value: '5' } });
    more.open = false;
    fireEvent.click(create);
    expect(more.open).toBe(true);
    expect(mocked.post).not.toHaveBeenCalled();
  });
});

describe('Aplicar a varios', () => {
  it('stays while it publishes and tries again only with who was left out', async () => {
    answers['/coach/programs/p1'] = { id: 'p1', name: 'Fuerza', weeks: 1, days: [] };
    for (const { linkId } of people)
      answers[`/coach/clients/${linkId}/block`] = { block: null, weeks: [] };
    const waiting: (() => void)[] = [];
    mocked.post.mockImplementation(
      (url) =>
        new Promise((done, fail) =>
          waiting.push(() => (url.includes('/b/') ? fail(new Error('red')) : done({ data: {} }))),
        ),
    );
    const onClose = vi.fn();
    wrap(
      <ApplyDialog
        applying={{ row: { id: 'p1', name: 'Fuerza' }, kind: 'training' }}
        onClose={onClose}
      />,
    );
    for (const name of ['Ana', 'Bea'])
      fireEvent.click(
        await screen.findByRole('checkbox', { name: new RegExp(name), hidden: true }),
      );
    fireEvent.click(screen.getByText('Continuar con 2'));
    fireEvent.click(await screen.findByText('Publicar a 2'));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(dialog);
    fireEvent.click(screen.getByLabelText('Cerrar'));
    fireEvent(dialog, new Event('close'));
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(waiting).toHaveLength(2));
    waiting.splice(0).forEach((end) => end());

    const again = await screen.findByText('Reintentar con 1');
    expect(screen.getByText('No se pudo publicar')).toBeTruthy();
    mocked.post.mockResolvedValue({ data: {} });
    fireEvent.click(again);
    fireEvent.click(await screen.findByText('Listo'));
    expect(mocked.post).toHaveBeenCalledTimes(3);
    expect(mocked.post.mock.calls[2][0]).toBe('/coach/clients/b/programs');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('after a conflict shows what it would publish now before publishing it', async () => {
    const version = (updatedAt: string, name: string) => {
      answers['/coach/programs/p1'] = { id: 'p1', name, weeks: 1, days: [], updatedAt };
    };
    version('v1', 'Fuerza');
    answers['/coach/clients/a/block'] = { block: null, weeks: [] };
    mocked.post.mockRejectedValueOnce(refused(409, 'Se ha cambiado'));
    wrap(
      <ApplyDialog
        applying={{ row: { id: 'p1', name: 'Fuerza' }, kind: 'training' }}
        onClose={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ana/, hidden: true }));
    fireEvent.click(screen.getByText('Continuar con 1'));
    const publish = await screen.findByText('Publicar a 1');
    version('v2', 'Fuerza nueva');
    fireEvent.click(publish);
    fireEvent.click(await screen.findByText('Revisar 1'));

    expect(await screen.findByText('Aplicar «Fuerza nueva»')).toBeTruthy();
    expect(screen.getByText(/La plantilla ha cambiado/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledTimes(1);
    mocked.post.mockResolvedValue({ data: {} });
    fireEvent.click(await screen.findByText('Publicar a 1'));
    await screen.findByText('Listo');
    expect(mocked.post.mock.calls[1][1]).toMatchObject({ programUpdatedAt: 'v2' });
  });

  it('closes the dialog itself, which gives the focus back', async () => {
    const onClose = vi.fn();
    wrap(
      <ApplyDialog
        applying={{ row: { id: 'p1', name: 'Fuerza' }, kind: 'training' }}
        onClose={onClose}
      />,
    );
    const dialog = screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
    dialog.close = vi.fn(() => fireEvent(dialog, new Event('close')));
    fireEvent.click(screen.getByLabelText('Cerrar'));
    expect(dialog.close).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

/** Ana with every service agreed, except what is said. */
const withAll = (over: object = {}, person = people[0]) => ({
  ...person,
  setup: {
    ...person.setup,
    services: { training: true, nutrition: true, progress: true, ...over },
  },
});

describe('Aplicar desde el editor', () => {
  const targets = (kcal: number) => ({ kcal, protein: kcal - 1250, carbs: 100, fat: 60 });
  const plan = (version: number) => ({
    id: 'x1',
    name: 'Base',
    version,
    updatedAt: `v${version}`,
    content: { training: targets(1400 + version), rest: targets(1400), notes: null, meals: [] },
  });
  const program = (version: number) => ({
    id: 'x1',
    name: 'Base',
    weeks: 1,
    status: 'READY',
    notes: null,
    updatedAt: `v${version}`,
    days: [
      {
        week: 1,
        dayIndex: 1,
        name: `Día ${version}`,
        notes: null,
        exercises: [{ exerciseId: 'e', exerciseName: 'Remo', sets: 3, repsMin: 5, repsMax: 5 }],
      },
    ],
  });

  it.each([
    ['pautas', '/coach/nutrition-templates/x1', plan],
    ['programas', '/coach/programs/x1', program],
  ] as const)(
    'says that %s changed elsewhere, and keeps the result on screen',
    async (page, url, saved) => {
      answers['/coach/clients'] = [withAll()];
      answers[url] = saved(1);
      answers['/coach/clients/a/block'] = { block: null, weeks: [] };
      answers['/coach/clients/a/nutrition-plan'] = '';
      mocked.post.mockResolvedValue({ data: {} });
      wrap(<p />, `/entrenador/${page}/x1`);
      const open = await screen.findByText('Aplicar a…');
      answers[url] = saved(2);
      fireEvent.click(open);
      fireEvent.click(await screen.findByRole('checkbox', { name: /Ana/, hidden: true }));
      fireEvent.click(screen.getByText('Continuar con 1'));
      expect(await screen.findByText(/La plantilla ha cambiado/)).toBeTruthy();
      fireEvent.click(screen.getByText('Publicar a 1'));
      expect(await screen.findByText('Listo')).toBeTruthy();
      expect(screen.getByText(/^Publicada/)).toBeTruthy();
      // The editor behind has started again with the new version, and the dialog is still there.
      const shown = page === 'pautas' ? '152' : 'Día 2';
      await waitFor(() => expect(screen.getAllByDisplayValue(shown).length).toBeGreaterThan(0));
      expect(screen.getByText('Listo')).toBeTruthy();
    },
  );

  it('says nothing when what is saved is what is shown', async () => {
    answers['/coach/clients'] = [withAll()];
    answers['/coach/nutrition-templates/x1'] = plan(1);
    answers['/coach/clients/a/nutrition-plan'] = '';
    wrap(<p />, '/entrenador/pautas/x1');
    fireEvent.click(await screen.findByText('Aplicar a…'));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ana/, hidden: true }));
    fireEvent.click(screen.getByText('Continuar con 1'));
    await screen.findByText('Publicar a 1');
    expect(screen.queryByText(/La plantilla ha cambiado/)).toBeNull();
  });
});

describe('Servicio apagado', () => {
  const without = (service: 'training' | 'nutrition') => withAll({ [service]: false });

  it.each(['training', 'nutrition'] as const)(
    'does not offer a template to who has no %s with them',
    async (service) => {
      answers['/coach/clients'] = [without(service), withAll({}, people[1])];
      wrap(
        <ApplyDialog
          applying={{ row: { id: 'p1', name: 'Base' }, kind: service }}
          onClose={() => undefined}
        />,
      );
      expect(await screen.findByRole('checkbox', { name: /Bea/, hidden: true })).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: /Ana/, hidden: true })).toBeNull();
    },
  );

  it('does not ask on Home for the week of who does not train with them', () => {
    const rows = [without('training'), people[1]].map((person) => ({
      link: person,
      status: status(person.linkId, { nextWeekStatus: 'MISSING' }),
    })) as unknown as CoachRow[];
    wrap(<CoachHomeBoard rows={rows} />);
    const weeks = screen.getByRole('region', { name: /Semanas por entregar/ });
    expect(within(weeks).getByText('Bea')).toBeTruthy();
    expect(within(weeks).queryByText('Ana')).toBeNull();
  });
});

describe('Sin conexión', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('does not take what it could not ask for as empty', async () => {
    onlineManager.setOnline(false);
    const line = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const notice = 'Sin conexión. Se pondrá al día al volver.';
    const screens: [ReactNode, RegExp][] = [
      [<CoachPlanningPage key="biblioteca" />, /Aún no has guardado/],
      [
        <ApplyDialog
          key="aplicar"
          applying={{ row: { id: 'p1', name: 'Fuerza' }, kind: 'training' }}
          onClose={() => undefined}
        />,
        /te ha dado permiso/,
      ],
      [<CheckinTemplateEditor key="preguntas" />, /Guardar preguntas/],
      [
        <ProgramSessions key="dias" linkId="a" assignmentId="x" exerciseName={String} />,
        /Todavía no tiene días/,
      ],
    ];
    for (const [ui, lie] of screens) {
      wrap(ui);
      expect(await screen.findByText(notice)).toBeTruthy();
      expect(screen.queryByText(lie)).toBeNull();
      cleanup();
    }
    wrap(<p />, '/entrenador/programas/p1');
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.queryByText(/No se encontró/)).toBeNull();
    line.mockRestore();
  });
});

it('keeps offering «Atletas» once another word is chosen', async () => {
  setClientTerm('CLIENTE');
  wrap(<ProfessionalSettingsEditor section="perfil" />);
  expect((await screen.findAllByText('Atletas')).length).toBeGreaterThan(0);
  setClientTerm('ATLETA');
});

describe('Biblioteca', () => {
  it('moves what has outgrown its shelf, and keeps what was filed above its size', () => {
    const block = { weeks: 8, dayCount: 24 };
    expect(programShelf(block, { category: 'SESSION' })).toBe('PROGRAM');
    expect(programShelf({ weeks: 1, dayCount: 3 }, { category: 'SESSION' })).toBe('WEEK');
    expect(programShelf({ weeks: 1, dayCount: 1 }, { category: 'WEEK' })).toBe('WEEK');
    expect(programShelf({ weeks: 1, dayCount: 1 })).toBe('SESSION');
  });

  it('files a session again when it is saved as a block, and goes back to that tab', async () => {
    const saved = {
      id: 'p1',
      name: 'Torso',
      notes: null,
      weeks: 1,
      status: 'READY',
      updatedAt: '2026-12-01T10:00:00Z',
      days: [1, 2].map((dayIndex) => ({
        week: 1,
        dayIndex,
        name: 'Torso',
        notes: null,
        exercises: [{ exerciseId: 'press', exerciseName: 'Press', sets: 3 }],
      })),
    };
    answers['/coach/programs/p1'] = saved;
    answers['/coach/library-items'] = [
      { ...defaultItem('PROGRAM', 'p1'), category: 'WEEK', favorite: true, tags: ['sbd'] },
    ];
    mocked.put.mockImplementation(async (url, body) => ({
      data: url === '/coach/library-items' ? [body] : { ...saved, ...(body as object), id: 'p1' },
    }));
    wrap(null, '/entrenador/programas/p1');
    const weeks = await screen.findByRole('spinbutton', { name: 'Semanas' });
    fireEvent.change(weeks, { target: { value: '4' } });
    fireEvent.blur(weeks);
    fireEvent.click(screen.getByRole('button', { name: /Guardar borrador/ }));
    await waitFor(() =>
      expect(mocked.put).toHaveBeenCalledWith(
        '/coach/library-items',
        expect.objectContaining({ id: 'p1', category: 'PROGRAM', favorite: true, tags: ['sbd'] }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Volver a la biblioteca')).toHaveAttribute(
        'href',
        '/entrenador/planificacion?pestana=programas',
      ),
    );
  });

  it('says the limit of days before copying over it, and keeps what was done', async () => {
    wrap(null, '/entrenador/programas/nuevo');
    const weeks = await screen.findByRole('spinbutton', { name: 'Semanas' });
    fireEvent.change(weeks, { target: { value: '52' } });
    fireEvent.blur(weeks);
    for (const day of ['lunes', 'martes', 'jueves', 'viernes'])
      fireEvent.click(await screen.findByLabelText(`Añadir entrenamiento el ${day}`));
    chooseOption(screen.getByLabelText('Copiar la semana 1 a'), 'all');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar semana 1' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Un bloque admite hasta 140 días de entreno y este tendría 208. Con 4 por semana caben 35 semanas.',
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
    cleanup();
    wrap(null, '/entrenador/programas/nuevo');
    expect(await screen.findByRole('spinbutton', { name: 'Semanas' })).toHaveValue(52);
    expect(screen.queryByLabelText('Añadir entrenamiento el lunes')).toBeNull();
  });

  it('finds words without accents, in any order, and tags with their «#»', () => {
    const text = 'Técnica de sentadilla (barra) sbd';
    for (const typed of ['tecnica', 'sentadilla barra', 'barra sent', '#sbd', ' ', 'cnica'])
      expect(matchesText(text, typed)).toBe(true);
    expect(matchesText(text, 'sentadilla goblet')).toBe(false);
  });

  it('keeps each tag once and names the one that is too long', async () => {
    expect(cleanTags([' sbd', 'SBD', '#sbd', 'Técnica', 'tecnica', ''])).toEqual([
      'sbd',
      'Técnica',
    ]);
    wrap(<LibraryItemFields item={defaultItem('PROGRAM', 'p1')} size="PROGRAM" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Etiquetas/), { target: { value: 'x'.repeat(41) } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('40 letras como mucho'));
    expect(mocked.put).not.toHaveBeenCalled();
  });
});

describe('Inicio', () => {
  const rows = people.map((person) => ({
    link: person,
    status: status(person.linkId, { nextWeekStatus: 'MISSING', repeatableWeek: true }),
  })) as unknown as CoachRow[];

  it('tells a week that did not get through from one that cannot be repeated', async () => {
    mocked.post.mockImplementation(async (url) => {
      if (url.includes('/a/')) throw new Error('Network Error');
      if (url.includes('/b/')) throw refused(400, 'No hay semana anterior que repetir.');
      return { data: {} };
    });
    wrap(<CoachHomeBoard rows={rows} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Repetir semana a 3' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(toast.error).toHaveBeenCalledWith(
      'No se ha podido publicar a Ana. Vuelve a intentarlo.',
    );
    expect(toast.error).toHaveBeenCalledWith(
      'Sin publicar: Bea. No hay semana que repetir: prepárala a mano.',
    );
  });

  it('says what could not be loaded and asks for it again', async () => {
    answers['/coach/home'] = refused(500, '');
    answers['/coach/clients/week'] = refused(500, '');
    wrap(<CoachHomeBoard rows={rows} />);
    const followups = screen.getByRole('region', { name: 'Seguimientos' });
    const again = await within(followups).findByRole('button', { name: 'Reintentar' });
    const watch = screen.getByRole('region', { name: 'Por vigilar' });
    const reload = await within(watch).findByRole('button', { name: 'Reintentar' });
    answers['/coach/home'] = {
      meets: [{ linkId: 'a', id: 'm', name: 'Copa', date: '2027-03-01' }],
    };
    answers['/coach/clients/week'] = { rows: [] };
    fireEvent.click(again);
    fireEvent.click(reload);
    expect(await screen.findByText('Copa')).toBeTruthy();
    expect(await within(watch).findByText('Nadie necesita atención.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });
});

describe('Atletas', () => {
  const names = () => {
    const table = screen.getByRole('table');
    return within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('.coach-row-link')?.textContent);
  };

  it('leaves who has no figure last both ways, and starts a new order from its beginning', async () => {
    answers['/coach/clients/status'] = [
      status('a', { weightChange: -1, nextWeekStatus: 'SCHEDULED' }),
      status('b'),
      status('c', { weightChange: 2, nextWeekStatus: 'MISSING' }),
    ];
    wrap(<CoachClientsPage />, '/entrenador/atletas?orden=weight&sentido=desc');
    await waitFor(() => expect(names()).toEqual(['Carla', 'Ana', 'Bea']));
    for (const order of [
      ['Carla', 'Ana', 'Bea'],
      ['Ana', 'Carla', 'Bea'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
      await waitFor(() => expect(names()).toEqual(order));
    }
    chooseOption(screen.getByLabelText('Ordenar'), 'name');
    await waitFor(() => expect(names()).toEqual(['Ana', 'Bea', 'Carla']));
  });

  it('searches and filters the week as the list, with its columns still', async () => {
    answers['/coach/clients/status'] = [
      status('a'),
      status('b', { pendingReplies: 1 }),
      status('c'),
    ];
    answers['/coach/clients/week'] = {
      start: '2026-12-14',
      days: 7,
      rows: people.map(({ linkId }) => ({
        linkId,
        level: 'GREEN',
        signals: [],
        steps: linkId === 'c' ? { average: 8000, goal: null } : null,
      })),
    };
    wrap(<CoachClientsPage />, '/entrenador/atletas?vista=semana&semana=2026-12-14');
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(screen.queryByLabelText('Ordenar')).toBeNull();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'an' } });
    await waitFor(() => expect(names()).toEqual(['Ana']));
    expect(screen.getByRole('button', { name: 'Pasos' })).toBeTruthy();

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Filtrar atletas'), { target: { value: 'checkin' } });
    await waitFor(() => expect(names()).toEqual(['Bea']));
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(await screen.findByText(/Ningún atleta coincide con «zzz»/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(screen.getByRole('region', { name: 'Revisión de la semana' })).toBeTruthy();
  });

  it('says once that a follow-up waits for the athlete', async () => {
    const signals = [{ reason: 'CHECKIN_MISSING', level: 'AMBER', value: 2 }];
    answers['/coach/clients/week'] = { rows: [{ linkId: 'a', level: 'AMBER', signals }] };
    wrap(
      <RosterInspector
        row={{ link: people[0], status: status('a', { signals }) } as unknown as CoachRow}
        href={(id) => `/${id}`}
      />,
    );
    // The alert itself, once the week is in.
    await waitFor(() => expect(document.querySelector('.roster-inspector-signals')).not.toBeNull());
    expect(screen.getAllByRole('button', { name: /seguimiento/i })).toHaveLength(1);
    expect(screen.getByText('Nada pendiente por tu parte.')).toBeTruthy();
  });
});

describe('Seguimientos', () => {
  it('walks its own list, not the one of the athletes with the same filters', async () => {
    const at = (address: string) => ({
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    });
    renderHook(() => useKeepReviewsWalk('', ['c', 'a']));
    const useIds = () => useWalk().map(({ linkId }) => linkId);
    const from = renderHook(useIds, at('/ficha?lista=&origen=revisiones'));
    await waitFor(() => expect(from.result.current).toEqual(['c', 'a']));
    expect(renderHook(useIds, at('/ficha?lista=')).result.current).toEqual([]);
  });

  it('passes the focus to the next one when the answer is sent', async () => {
    answers['/coach/clients/status'] = [status('a'), status('b', { pendingReplies: 1 })];
    answers['/coach/clients/a/checkins'] = [
      {
        id: 'c1',
        linkId: 'a',
        weekStart: '2026-11-02',
        energy: 4,
        sleep: 3,
        answers: [],
        notes: '',
        coachReply: null,
        repliedAt: null,
        createdAt: '2026-11-03T10:00:00Z',
        updatedAt: '2026-11-03T10:00:00Z',
      },
    ];
    mocked.post.mockReturnValue(new Promise(() => undefined));
    mocked.put.mockReturnValue(new Promise(() => undefined));
    wrap(<CheckinsSection link={people[0] as never} />);
    const box = await screen.findByLabelText('Tu respuesta');
    act(() => box.focus());
    fireEvent.change(box, { target: { value: 'Buen trabajo' } });
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    const next = await screen.findByRole('link', { name: /Siguiente por responder: Bea/ });
    await waitFor(() => expect(next).toHaveFocus());
  });
});

it('says why the settings cannot be saved, whatever part is open', async () => {
  const view = wrap(<ProfessionalSettingsEditor section="perfil" />);
  fireEvent.change(await screen.findByLabelText('Nombre profesional'), { target: { value: ' ' } });
  view.unmount();
  wrap(<ProfessionalSettingsEditor section="pautar" />);
  expect(await screen.findByText('Falta tu nombre profesional, en Perfil.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
});

describe('Receta', () => {
  const recipe = {
    id: 'r1',
    name: 'Bowl',
    description: null,
    kcal: 80,
    protein: 10,
    carbs: 10,
    fat: 0,
    updatedAt: '2026-12-01T10:00:00Z',
  };

  it('does not go over what another tab saved: it offers to keep both', async () => {
    answers['/coach/recipes'] = [recipe];
    mocked.put.mockImplementation(async () => {
      answers['/coach/recipes'] = [
        { ...recipe, name: 'Bowl de la otra', updatedAt: '2026-12-02T10:00:00Z' },
      ];
      throw refused(409, 'Se ha cambiado');
    });
    mocked.post.mockResolvedValue({ data: recipe });
    wrap(null, '/entrenador/recetas?editar=r1');
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'La mía' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar como nueva' }));
    expect(mocked.put).toHaveBeenCalledWith(
      '/coach/recipes/r1',
      expect.objectContaining({ updatedAt: recipe.updatedAt }),
    );
    expect(await screen.findByText('Biblioteca')).toBeTruthy();
    const [, body] = mocked.post.mock.calls[0];
    expect(body).toMatchObject({ name: 'La mía' });
    expect(body).not.toHaveProperty('updatedAt');
  });

  it('forgets what was written when it is cancelled', async () => {
    wrap(null, '/entrenador/recetas?nueva=1');
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'A medias' } });
    fireEvent.click(screen.getByRole('link', { name: 'Cancelar' }));
    await screen.findByText('Biblioteca');
    cleanup();
    wrap(null, '/entrenador/recetas?nueva=1');
    expect(await screen.findByLabelText('Nombre')).toHaveValue('');
  });
});
