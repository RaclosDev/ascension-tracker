import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api/client';
import CoachTourPage from '../pages/CoachTourPage';
import { readTourProgress, saveTourProgress } from '../components/coach/tour/progress';
import { COACH_TOUR_STEPS, TOUR_ROUTES, tourSteps } from '../components/coach/tour/steps';
import { installCoachTourPreview, tourResponse } from '../components/coach/tour/CoachTourPreview';
import {
  placeCard,
  stepDone,
  stepIsTask,
  stepOnPath,
  typeInto,
  unionRect,
} from '../components/coach/tour/engine';
import { tourNextWeek } from '../components/coach/tour/CoachTourFixtures';
import { tourRouteAllowed } from '../components/coach/tour/frame';
import { isSavedWeek } from '../lib/coach/weeks';
import { useSessionDraft } from '../hooks/useSessionDraft';

const auth = vi.hoisted(() => ({ user: { email: 'tour@test.example' } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/coach/api', async (original) => ({
  ...(await original<typeof import('../lib/coach/api')>()),
  useCoachProfile: () => ({ data: { coach: true } }),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

/** The example account, as the tour's frame sees it. */
function inTourFrame() {
  const frame = document.createElement('iframe');
  frame.dataset.coachTour = 'v2';
  vi.spyOn(window, 'frameElement', 'get').mockReturnValue(frame);
  return installCoachTourPreview();
}
const step = (id: string) => COACH_TOUR_STEPS.find((item) => item.id === id)!;

describe('Coach tour', () => {
  it('never restores, replaces or clears real drafts and does not block leaving the tour', () => {
    const frame = document.createElement('iframe');
    frame.dataset.coachTour = 'v2';
    vi.spyOn(window, 'frameElement', 'get').mockReturnValue(frame);
    const key = `ascension:draft:${auth.user.email}:professional-settings`;
    const original = JSON.stringify({ savedAt: Date.now(), value: 'Real draft' });
    sessionStorage.setItem(key, original);
    const { result } = renderHook(() =>
      useSessionDraft(
        'professional-settings',
        'Example',
        (value): value is string => typeof value === 'string',
      ),
    );
    expect(result.current.value).toBe('Example');
    act(() => result.current.setValue('Changed example'));
    expect(result.current.value).toBe('Changed example');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
    expect(sessionStorage.getItem(key)).toBe(original);
    act(() => result.current.clear());
    expect(sessionStorage.getItem(key)).toBe(original);
    sessionStorage.removeItem(key);
  });
  it('starts a chapter in the real-screen route and persists its position', () => {
    render(
      <MemoryRouter initialEntries={['/entrenador/guia']}>
        <Routes>
          <Route path="/entrenador/guia" element={<CoachTourPage />} />
          <Route path="/entrenador/guia/recorrido" element={<p>Recorrido abierto</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const chapter = step('copy');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(chapter.chapter) }));
    expect(screen.getByText('Recorrido abierto')).toBeInTheDocument();
    expect(readTourProgress(auth.user.email)).toMatchObject({
      status: 'started',
      step: COACH_TOUR_STEPS.findIndex((item) => item.chapter === chapter.chapter),
      route: 'completo',
    });
  });
  it('keeps progress account-scoped and survives blocked storage', () => {
    const account = 'private-tour@test';
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Blocked');
    });
    saveTourProgress(account, { status: 'started', step: 8 });
    expect(readTourProgress(account)).toEqual({ status: 'started', step: 8 });
    expect(readTourProgress('another-account@test')).toBeNull();
  });
  it('allows only coach screens and utilities in navigation messages', () => {
    for (const item of COACH_TOUR_STEPS)
      if (item.path) expect(tourRouteAllowed(item.path)).toBe(true);
    for (const path of [
      'https://example.com',
      '/settings',
      '/entrenador/guia/recorrido',
      '//example.com',
      '/entrenador/../settings',
    ])
      expect(tourRouteAllowed(path)).toBe(false);
  });

  describe('steps', () => {
    it('have unique ids, something to say and, when they wait, something to do', () => {
      expect(new Set(COACH_TOUR_STEPS.map((item) => item.id)).size).toBe(COACH_TOUR_STEPS.length);
      for (const item of COACH_TOUR_STEPS) {
        expect(item.title.length, item.id).toBeGreaterThan(5);
        expect(item.body.length, item.id).toBeGreaterThan(40);
        // A step that waits for the coach says what to do and points at where to do it.
        expect(!!item.task, item.id).toBe(stepIsTask(item));
        if (stepIsTask(item)) expect(item.target, item.id).toBeTruthy();
      }
    });
    it('are mostly things the coach does on the screen', () => {
      const tasks = COACH_TOUR_STEPS.filter(stepIsTask).length;
      expect(tasks).toBeGreaterThan(COACH_TOUR_STEPS.length * 0.45);
    });
    it('keep whole chapters in the short routes and always say goodbye', () => {
      for (const route of Object.keys(TOUR_ROUTES) as (keyof typeof TOUR_ROUTES)[]) {
        const steps = tourSteps(route);
        expect(steps.at(-1)?.id).toBe('finish');
        expect(steps.length).toBeLessThanOrEqual(COACH_TOUR_STEPS.length);
      }
      expect(tourSteps('completo')).toEqual(COACH_TOUR_STEPS);
      const phone = tourSteps('completo', 390);
      expect(phone.length).toBeLessThan(COACH_TOUR_STEPS.length);
      expect(new Set(phone.map((step) => step.chapter))).toEqual(
        new Set(COACH_TOUR_STEPS.map((step) => step.chapter)),
      );
      expect(tourSteps(undefined)).toHaveLength(COACH_TOUR_STEPS.length);
    });
    it('leave out only what a window that wide does not draw', () => {
      const left = (width: number) => {
        const ids = tourSteps('completo', width).map((item) => item.id);
        return COACH_TOUR_STEPS.map((item) => item.id).filter((id) => !ids.includes(id));
      };
      expect(left(1440)).toEqual([]);
      expect(left(1100)).toEqual([]);
      expect(left(1024)).toEqual(['set-history', 'add-open', 'add-search', 'add-pick']);
      expect(left(768)).toEqual(expect.arrayContaining(['grid', 'athlete-file', 'account']));
      const at = (width: number, id: string) =>
        tourSteps('completo', width).find((item) => item.id === id)!;
      expect(at(900, 'open-client').target).toContain('coach-card-link');
      expect(at(1024, 'open-client').target).toContain('coach-row-link');
      expect(at(900, 'go-clients').title).toBe('El menú lateral');
      // Where the file is always in view there is no button to close it with.
      expect(at(900, 'review-open').prepare).toEqual([]);
      expect(at(1024, 'review-open').prepare).toHaveLength(1);
    });
    it('start from any address of the screen they belong to', () => {
      const week = step('copy');
      expect(stepOnPath(week, '/entrenador/atletas/tour-lucia?lista=')).toBe(true);
      expect(stepOnPath(week, `/entrenador/atletas/tour-lucia?seccion=semana&dia=3`)).toBe(true);
      expect(stepOnPath(week, '/entrenador/atletas/tour-lucia?seccion=semana&vista=revision')).toBe(
        false,
      );
      expect(stepOnPath(step('home'), '/entrenador')).toBe(true);
      expect(stepOnPath(step('home'), '/entrenador/atletas')).toBe(false);
    });
  });

  describe('engine', () => {
    it('knows a task is done by what is on screen, where the app is or what changed', () => {
      document.body.innerHTML = '<input class="name" value="" />';
      const typing = {
        ...step('invite-name'),
        watch: () => document.querySelector('input')!.value,
      };
      expect(stepDone(typing, document, '/entrenador/atletas', '')).toBe(false);
      document.querySelector('input')!.value = 'Ana';
      expect(stepDone(typing, document, '/entrenador/atletas', '')).toBe(true);
      // Before the screen was read for the first time, nothing counts as changed.
      expect(stepDone(typing, document, '/entrenador/atletas', null)).toBe(false);
      const moving = step('go-clients');
      expect(stepDone(moving, document, '/entrenador', null)).toBe(false);
      expect(stepDone(moving, document, '/entrenador/atletas?filtro=x', null)).toBe(true);
      // A step that only explains is never done by itself.
      expect(stepDone(step('home'), document, '/entrenador', null)).toBe(false);
    });
    it('types the way a person does, so the app notices', () => {
      document.body.innerHTML = '<textarea></textarea>';
      const field = document.querySelector('textarea')!;
      const heard = vi.fn();
      field.addEventListener('input', heard);
      typeInto(field, 'Hola');
      expect(field.value).toBe('Hola');
      expect(heard).toHaveBeenCalledTimes(1);
    });
    it('joins the boxes of what a step leaves usable', () => {
      expect(unionRect([])).toBeNull();
      expect(
        unionRect([
          { left: 10, top: 20, width: 30, height: 10 },
          { left: 30, top: 5, width: 40, height: 50 },
        ]),
      ).toEqual({ left: 10, top: 5, width: 60, height: 50 });
    });
    it('never puts the card on what it points at while there is room beside it', () => {
      const card = { width: 356, height: 300 };
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 1920, height: 1080 },
      ])
        for (const hole of [
          { left: 12, top: 180, width: 52, height: 48 },
          { left: viewport.width - 170, top: 14, width: 160, height: 40 },
          { left: 500, top: 400, width: 300, height: 120 },
          { left: 330, top: viewport.height - 80, width: 200, height: 60 },
        ]) {
          const spot = placeCard(hole, card, viewport);
          const apart =
            spot.left + card.width <= hole.left ||
            spot.left >= hole.left + hole.width ||
            spot.top + card.height <= hole.top ||
            spot.top >= hole.top + hole.height;
          expect(apart, JSON.stringify({ viewport, hole, spot })).toBe(true);
          expect(spot.left).toBeGreaterThanOrEqual(12);
          expect(spot.top).toBeGreaterThanOrEqual(12);
          expect(spot.left + card.width).toBeLessThanOrEqual(viewport.width - 12);
          expect(spot.top + card.height).toBeLessThanOrEqual(viewport.height - 12);
        }
    });
    it('keeps the card off what the step talks about and over the emptiest part', () => {
      const card = { width: 356, height: 300 };
      const viewport = { width: 1440, height: 900 };
      const hole = { left: 600, top: 300, width: 80, height: 40 };
      const keep = { left: 330, top: 60, width: 1080, height: 230 };
      const kept = placeCard(hole, card, viewport, [keep]);
      expect(kept.top >= keep.top + keep.height || kept.left + card.width <= keep.left).toBe(true);
      // Everything is taken but the bottom right corner: the card goes there.
      const corner = placeCard(hole, card, viewport, [], (box) =>
        box.left > 1000 && box.top > 500 ? 0 : 1,
      );
      expect(corner.left).toBeGreaterThan(1000);
      expect(corner.top).toBeGreaterThan(500);
    });
    it('centres the card when there is nothing to point at and docks it on a phone', () => {
      const card = { width: 356, height: 300 };
      expect(placeCard(null, card, { width: 1440, height: 900 })).toEqual({ left: 542, top: 300 });
      const phone = { width: 390, height: 844 };
      const low = placeCard({ left: 20, top: 760, width: 80, height: 60 }, card, phone);
      const high = placeCard({ left: 20, top: 20, width: 80, height: 60 }, card, phone);
      expect(low.top).toBe(12);
      expect(high.top).toBe(844 - 300 - 12);
    });
  });

  describe('example account', () => {
    it('cannot be installed in the real app', () => {
      expect(() => installCoachTourPreview()).toThrow('pantalla aislada');
    });
    it('isolates reads and keeps what the coach does in memory, never on the network', async () => {
      const interceptor = inTourFrame();
      try {
        const result = await api.get('/coach/clients');
        expect(result.data[0].client.name).toBe('Lucía Vega');
        result.data[0].client.name = 'Changed';
        expect((await api.get('/coach/clients')).data[0].client.name).toBe('Lucía Vega');

        // Preparing and publishing next week, as the tour asks.
        const path = `/coach/clients/tour-lucia/weeks/${tourNextWeek}`;
        const empty = (await api.get(path)).data;
        expect(isSavedWeek(empty)).toBe(true);
        expect(empty.version).toBe(0);
        const content = { ...empty.content, decision: 'Semana suave' };
        const draft = (await api.put(path, { content, expectedVersion: 0 })).data;
        expect(draft).toMatchObject({ version: 1, publishedVersion: null });
        const published = (await api.post(`${path}/publish`, { expectedVersion: 1 })).data;
        expect(published.publishedVersion).toBe(1);
        expect((await api.get(path)).data.content.decision).toBe('Semana suave');
        const status = (await api.get('/coach/clients/tour-lucia/status')).data;
        expect(status.nextWeekStatus).toBe('SCHEDULED');

        // Answering the check-in clears it from what is pending.
        const [checkin] = (await api.get('/coach/clients/tour-lucia/checkins')).data;
        expect(checkin.coachReply).toBeNull();
        const replied = await api.put(`/coach/clients/tour-lucia/checkins/${checkin.id}/reply`, {
          reply: 'Bien hecho',
        });
        expect(replied.data.coachReply).toBe('Bien hecho');
        expect((await api.get('/coach/clients/tour-lucia/status')).data.pendingReplies).toBe(0);

        // An invitation exists only inside the demo.
        const invitation = (await api.post('/coach/invitations', { clientName: 'Ana' })).data;
        expect(invitation).toMatchObject({ clientName: 'Ana', token: 'demo-del-tour' });
        expect((await api.get('/coach/invitations')).data).toHaveLength(1);

        // What the demo cannot do says so, and nothing outside the coach's area gets through.
        for (const url of ['/settings', '/workouts', '/coaching/permissions'])
          await expect(api.post(url, {})).rejects.toMatchObject({ code: 'ERR_TOUR_DEMO' });
        await expect(api.get('/unexpected')).rejects.toBeDefined();
      } finally {
        api.interceptors.request.eject(interceptor);
      }
    });
    it('starts every tour from the same account', async () => {
      const first = inTourFrame();
      await api.post('/coach/invitations', { clientName: 'Ana' });
      api.interceptors.request.eject(first);
      const second = installCoachTourPreview();
      try {
        expect((await api.get('/coach/invitations')).data).toEqual([]);
      } finally {
        api.interceptors.request.eject(second);
      }
    });
    it('provides the shapes the real screens expect', () => {
      expect(tourResponse('/coach/library-items')).toEqual(
        expect.arrayContaining([expect.objectContaining({ type: 'PROGRAM', category: 'SESSION' })]),
      );
      const workouts = tourResponse('/coach/clients/tour-lucia/workouts') as { content: unknown[] };
      expect(workouts.content.length).toBeGreaterThan(0);
      expect(tourResponse('/coach/clients/tour-mateo/progress-photos')).toEqual({ photos: [] });
      expect(isSavedWeek(tourResponse(`/coach/clients/tour-lucia/weeks/${tourNextWeek}`))).toBe(
        true,
      );
      // Lucía's meals, weight and competitions come from the public demo's athlete.
      expect(tourResponse('/coach/clients/tour-lucia/nutrition-plan')).toBeTruthy();
      expect(tourResponse('/coach/clients/tour-lucia/weights/weekly')).not.toHaveLength(0);
    });
  });
});
