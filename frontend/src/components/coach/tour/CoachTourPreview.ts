import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { addDays, format, parseISO } from 'date-fns';
import api from '../../../api/client';
import { isCoachTourFrame } from './frame';
import {
  emptyWeek,
  tourAssignment,
  tourCalories,
  tourCheckins,
  tourClients,
  tourInvitations,
  tourLibrary,
  tourPrograms,
  tourProgramSummary,
  tourSessions,
  tourSettings,
  tourStatuses,
  tourSeries,
  carlaIdleDays,
  tourWeek,
  tourWorkouts,
} from './CoachTourFixtures';
import type { Program, ProgramAssignment } from '../../../lib/coach/coachPrograms';
import type { SavedWeek } from '../../../lib/coach/weeks';
import type { LibraryItem } from '../../../lib/coach/library';
import type { ReviewRow } from '../../../lib/coach/weekReview';
import { who } from '@/lib/coach/who';
import { luciaResponse } from '../../../demo/lucia';

/**
 * The example account the tour works on. It lives in memory, inside the tour's own frame: what
 * the coach does there is kept until the tour is closed, and never reaches their real account.
 */
function createWorld() {
  return structuredClone({
    settings: tourSettings,
    clients: tourClients,
    statuses: tourStatuses,
    invitations: tourInvitations,
    checkins: tourCheckins,
    template: {
      questions: ['¿Qué ha ido bien?', '¿Qué sesión te ha costado más?'],
      custom: true,
    },
    programs: tourPrograms,
    library: tourLibrary,
    assignments: { 'tour-lucia': [tourAssignment] } as Record<string, ProgramAssignment[]>,
    weeks: {} as Record<string, SavedWeek>,
    power: {} as Record<string, { version: number; profile: unknown }>,
    serial: 0,
  });
}
type World = ReturnType<typeof createWorld>;

const now = () => new Date().toISOString();
const unavailable = () =>
  new Error(
    `Esto no está disponible en la demo del tour. Sal del recorrido para hacerlo con tus ${who.many}.`,
  );

const defaultPower = (linkId: string) => ({
  enabled: linkId === 'tour-lucia',
  equipment: 'CLASSIC',
  federation: 'Ejemplo',
  trainingMax: { squat: 110, bench: 65, deadlift: 140 },
  marks: [],
  exerciseMappings: [],
  notes: 'Preparación de fuerza.',
});

/** What Lucía eats, weighs and lifts in competition comes from the public demo's athlete. */
const FROM_DEMO =
  /^(nutrition|nutrition-plan|targets|weights|steps|powerlifting|day-comments)(\/|$)/;

function clientRead(world: World, linkId: string, rest: string, params: URLSearchParams) {
  if (
    linkId === 'tour-lucia' &&
    FROM_DEMO.test(rest) &&
    !(rest === 'powerlifting' && world.power[linkId])
  )
    return luciaResponse(`/coach/clients/${linkId}/${rest}`, params, () =>
      ownClientRead(world, linkId, rest, params),
    );
  return ownClientRead(world, linkId, rest, params);
}

function ownClientRead(world: World, linkId: string, rest: string, params: URLSearchParams) {
  const client = world.clients.find((item) => item.linkId === linkId);
  if (!client) throw new Error(`Atleta de ejemplo desconocido: ${linkId}`);
  const lucia = linkId === 'tour-lucia';
  const assignments = world.assignments[linkId] ?? [];
  if (rest === '') return client;
  if (rest === 'status') return world.statuses.find((item) => item.linkId === linkId);
  if (rest === 'checkins') return world.checkins.filter((item) => item.linkId === linkId);
  if (rest === 'checkin-template') return world.template;
  if (rest === 'powerlifting')
    return {
      linkId,
      version: world.power[linkId]?.version ?? 1,
      updatedAt: null,
      profile: world.power[linkId]?.profile ?? defaultPower(linkId),
    };
  const week = /^weeks\/(\d{4}-\d{2}-\d{2})$/.exec(rest);
  if (week) return world.weeks[`${linkId}/${week[1]}`] ?? emptyWeek(linkId, week[1]);
  if (rest === 'programs') return assignments;
  const assigned = /^programs\/([^/]+)\/(plan|sessions)$/.exec(rest);
  if (assigned) {
    const assignment = assignments.find((item) => item.id === assigned[1]);
    const published = Object.values(world.weeks).find(
      (item) => item.assignmentId === assigned[1] && item.linkId === linkId,
    );
    if (assigned[2] === 'plan') {
      if (published) return published.content.program;
      return world.programs.find((item) => item.id === assignment?.programId);
    }
    if (published)
      return published.content.program.days.map((day) => ({
        dayId: `${assigned[1]}-${day.dayIndex}`,
        week: 1,
        dayIndex: day.dayIndex,
        date: format(addDays(parseISO(published.weekStart), day.dayIndex - 1), 'yyyy-MM-dd'),
        name: day.name,
        notes: day.notes,
        exercises: day.exercises,
        workoutId: null,
        workoutName: null,
        finishedAt: null,
        origin: null,
        comment: null,
      }));
    return lucia ? tourSessions : [];
  }
  if (rest === 'block/percent-weeks') return [];
  if (rest === 'block') {
    const from = params.get('from') ?? tourWeek;
    return {
      block: null,
      weeks: Array.from({ length: Number(params.get('weeks') ?? 4) }, (_, index) => {
        const start = format(addDays(parseISO(from), index * 7), 'yyyy-MM-dd');
        return world.weeks[`${linkId}/${start}`] ?? emptyWeek(linkId, start);
      }),
    };
  }
  if (rest === 'nutrition-plan') return null;
  if (rest === 'workouts') {
    const content = lucia ? tourWorkouts : [];
    return { content, totalPages: content.length ? 1 : 0, totalElements: content.length };
  }
  if (rest === 'workouts/stats') {
    const done = lucia ? tourWorkouts : [];
    const sets = done.flatMap((item) => item.exercises.flatMap((ex) => ex.sets));
    return {
      totalWorkouts: done.length,
      totalDurationSeconds: done.length * 3720,
      totalVolume: sets.reduce((sum, set) => sum + Number(set.weight) * Number(set.reps), 0),
      totalSets: sets.length,
    };
  }
  if (rest === 'workouts/recent') {
    const since = Number(params.get('since') ?? 0);
    return lucia ? tourWorkouts.filter((item) => item.finishedAt >= since) : [];
  }
  const workout = /^workouts\/([^/]+)(\/prescription)?$/.exec(rest);
  if (workout && workout[1].startsWith('tour-workout-')) {
    const found = tourWorkouts.find((item) => item.id === workout[1]);
    if (!workout[2]) return found;
    // What the coach had set for that day, so the review can put it beside what was done.
    const session = tourSessions.find((item) => item.workoutId === workout[1]);
    return session
      ? {
          id: session.dayId,
          week: session.week,
          dayIndex: session.dayIndex,
          name: session.name,
          notes: session.notes,
          exercises: session.exercises,
        }
      : null;
  }
  const series = tourSeries[linkId];
  if (rest === 'weights/dashboard') {
    const weights = series.weights.filter((item) => item.average !== null);
    const current = weights[0]?.average ?? 0;
    const first = weights.at(-1)?.average ?? current;
    const goal = client.setup?.goalWeight ?? null;
    const weekly = weights.length > 1 ? (current - first) / (weights.length - 1) : 0;
    return {
      currentWeight: current,
      currentWeeklyAverage: current,
      totalLost: Number((current - first).toFixed(1)),
      remaining: goal === null ? null : Number((current - goal).toFixed(1)),
      goalWeight: goal,
      progress: goal === null ? null : 80,
      estimatedDate: tourWeek,
      avgWeeklyChange: Number(weekly.toFixed(2)),
      weeksActive: weights.length,
      bestWeekDelta: Math.min(...weights.map((item) => item.delta ?? 0)),
      bestWeekDate: tourWeek,
      streak: weights.length * 7,
    };
  }
  if (rest === 'weights')
    return series.weights.flatMap((item) =>
      item.days.flatMap((weight, day) =>
        weight === null
          ? []
          : [{ date: format(addDays(parseISO(item.weekStart), day), 'yyyy-MM-dd'), weight }],
      ),
    );
  if (rest === 'weights/weekly') return client.permissions.body ? series.weights : [];
  if (rest === 'steps/weekly') return client.permissions.body ? series.steps : [];
  // Only Lucía logs her meals in the example account, so only she has calories to add up.
  if (rest === 'nutrition/calories/weekly')
    return lucia && client.permissions.nutrition ? tourCalories : [];
  if (rest === 'targets')
    return {
      kcal: client.setup?.kcalGoal ?? 2200,
      macroStrategy: null,
      customProteinGrams: 120,
      customFatGrams: 70,
      customCarbsGrams: 270,
    };
  if (rest === 'progress-photos') return { photos: [] };
  // Whatever else a screen lists about an athlete starts empty in the example account.
  return [];
}

/** This week's reasons for each example athlete, so every colour comes with its why. */
function reviewDetails(linkId: string): Partial<ReviewRow> {
  const series = tourSeries[linkId];
  const [weight, lastWeight] = series.weights;
  const [steps] = series.steps;
  const measured: Partial<ReviewRow> = {
    weight:
      weight.average === null
        ? null
        : {
            average: weight.average,
            previous: lastWeight.average,
            change: weight.delta,
            changePercent:
              weight.delta === null || lastWeight.average === null
                ? null
                : Math.round((weight.delta / lastWeight.average) * 1000),
            days: weight.entries,
          },
    steps:
      steps.average === null ? null : { average: steps.average, goal: null, days: steps.entries },
  };
  if (linkId === 'tour-carla')
    return {
      ...measured,
      signals: [
        { reason: 'NOT_LOGGING', level: 'RED', value: carlaIdleDays() },
        { reason: 'FEW_WORKOUTS', level: 'RED', value: 3 },
        { reason: 'CHECKIN_MISSING', level: 'AMBER', value: 1 },
      ],
      training: { done: 0, planned: 3 },
      checkin: 'MISSING',
    };
  if (linkId === 'tour-lucia') {
    const goal = 8000;
    const share = steps.average === null ? 100 : Math.round((steps.average / goal) * 100);
    return {
      ...measured,
      steps: measured.steps && { ...measured.steps, goal },
      // Amber because her check-in is waiting for an answer; the steps say why if they fall short.
      signals: share < 100 ? [{ reason: 'FEW_STEPS', level: 'AMBER', value: share }] : [],
    };
  }
  return { ...measured, steps: measured.steps && { ...measured.steps, goal: 7000 } };
}

const LEVEL_ORDER = { RED: 0, AMBER: 1, GREY: 2, GREEN: 3 } as const;

function reviewWeek(world: World) {
  const rows: ReviewRow[] = world.clients.map((client) => {
    const status = world.statuses.find((item) => item.linkId === client.linkId);
    return {
      linkId: client.linkId,
      level: status?.level ?? 'GREEN',
      signals: [],
      paused: false,
      starting: false,
      lastActivity: status?.lastActivity ?? null,
      weight: null,
      steps: null,
      training: null,
      food: null,
      checkin: status?.pendingReplies ? 'SENT' : null,
      phone: null,
      contactedAt: null,
      ...reviewDetails(client.linkId),
    };
  });
  // The review reads from worst to best, as the real one does.
  rows.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
  return { start: tourWeek, days: 7, rows };
}

function tourRead(world: World, path: string, params = new URLSearchParams()): unknown {
  if (path === '/coach/profile') return { coach: true };
  if (path === '/coach/settings') return world.settings;
  if (path === '/coach/home') return { meets: [] };
  if (path === '/coach/checkin-template') return world.template;
  if (path === '/coach/clients') return world.clients;
  if (path === '/coach/clients/former') return [];
  if (path === '/coach/clients/status') return world.statuses;
  if (path === '/coach/clients/week') return reviewWeek(world);
  if (path === '/coach/invitations') return world.invitations;
  if (path === '/coach/programs') return world.programs.map(tourProgramSummary);
  if (path === '/coach/library-items') return world.library;
  if (path === '/coach/subscription')
    return {
      plan: 'TRIAL',
      status: 'ACTIVE',
      effectivePlan: 'TRIAL',
      maxClients: 10,
      activeClients: world.clients.length,
      aiDailyLimit: 20,
      trialEndsAt: null,
      currentPeriodEnd: null,
    };
  if (path === '/coach/billing')
    return { plans: [], annualMonths: 10, transferHolder: null, transferIban: null };
  const program = /^\/coach\/programs\/([^/]+)$/.exec(path);
  if (program) {
    const found = world.programs.find((item) => item.id === program[1]);
    if (!found) throw new Error(`Plantilla de ejemplo desconocida: ${program[1]}`);
    return found;
  }
  const client = /^\/coach\/clients\/([^/]+)\/?(.*)$/.exec(path);
  if (client) return clientRead(world, decodeURIComponent(client[1]), client[2], params);
  // Lists the example account has nothing in yet: recipes, nutrition templates, access log…
  if (/^\/(coach|coaching)\//.test(path)) return [];
  throw new Error(`Pantalla del tour sin datos: ${path}`);
}

function tourWrite(world: World, method: string, path: string, body: unknown): unknown {
  const data = (body ?? {}) as Record<string, unknown>;
  if (path === '/coach/settings' && method === 'put') {
    world.settings = {
      ...(data as unknown as World['settings']),
      version: world.settings.version + 1,
    };
    return world.settings;
  }
  if (path.endsWith('/checkin-template')) {
    if (method === 'put')
      world.template = { questions: (data.questions as string[]) ?? [], custom: true };
    return world.template;
  }
  if (path === '/coach/invitations' && method === 'post') {
    const id = `tour-invitation-${++world.serial}`;
    const invitation = {
      id,
      clientName: (data.clientName as string | undefined) ?? null,
      permissions: (data.permissions as World['clients'][number]['permissions']) ?? {
        training: true,
        editTraining: true,
        nutrition: true,
        editNutrition: true,
        body: true,
      },
      prefilled: !!data.profile,
      createdAt: now(),
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    };
    world.invitations.push(invitation);
    return { ...invitation, token: 'demo-del-tour' };
  }
  const invitation = /^\/coach\/invitations\/([^/]+)(\/renew)?$/.exec(path);
  if (invitation) {
    const found = world.invitations.find((item) => item.id === invitation[1]);
    if (method === 'delete') {
      world.invitations = world.invitations.filter((item) => item.id !== invitation[1]);
      return null;
    }
    if (found) return { ...found, token: 'demo-del-tour' };
  }
  if (path === '/coach/library-items' && method === 'put') {
    const item = data as unknown as LibraryItem;
    world.library = [
      ...world.library.filter((other) => other.id !== item.id || other.type !== item.type),
      item,
    ];
    return world.library;
  }
  if (path === '/coach/programs' && method === 'post') {
    const created = {
      ...(data as unknown as Program),
      id: `tour-created-${++world.serial}`,
      updatedAt: now(),
    };
    world.programs.push(created);
    return created;
  }
  const program = /^\/coach\/programs\/([^/]+)(\/duplicate)?$/.exec(path);
  if (program) {
    const index = world.programs.findIndex((item) => item.id === program[1]);
    if (index < 0) throw unavailable();
    if (method === 'delete') {
      world.programs.splice(index, 1);
      return null;
    }
    if (program[2]) {
      const copy = {
        ...structuredClone(world.programs[index]),
        id: `tour-created-${++world.serial}`,
        name: `${world.programs[index].name} (copia)`,
        updatedAt: now(),
      };
      world.programs.push(copy);
      return copy;
    }
    world.programs[index] = { ...(data as unknown as Program), id: program[1], updatedAt: now() };
    return world.programs[index];
  }
  const client = /^\/coach\/clients\/([^/]+)\/(.+)$/.exec(path);
  if (!client) throw unavailable();
  const linkId = decodeURIComponent(client[1]);
  const rest = client[2];
  const person = world.clients.find((item) => item.linkId === linkId);
  const status = world.statuses.find((item) => item.linkId === linkId);
  if (!person) throw unavailable();
  if (rest === 'setup' && method === 'put') {
    person.setup = data as unknown as typeof person.setup;
    return person.setup;
  }
  if (rest === 'notes' && method === 'put') {
    person.notes = data as unknown as typeof person.notes;
    return person.notes;
  }
  if (rest === 'contact' || rest === 'contacted') return null;
  if (rest === 'powerlifting' && method === 'put') {
    const version = (world.power[linkId]?.version ?? 1) + 1;
    world.power[linkId] = { version, profile: data.profile };
    return { linkId, version, updatedAt: now(), profile: data.profile };
  }
  const reply = /^checkins\/([^/]+)\/reply$/.exec(rest);
  if (reply && method === 'put') {
    const checkin = world.checkins.find((item) => item.id === reply[1]);
    if (!checkin) throw unavailable();
    checkin.coachReply = String(data.reply ?? '');
    checkin.repliedAt = now();
    if (status) status.pendingReplies = 0;
    return checkin;
  }
  const week = /^weeks\/(\d{4}-\d{2}-\d{2})(\/publish)?$/.exec(rest);
  if (week) {
    const key = `${linkId}/${week[1]}`;
    const saved = world.weeks[key] ?? emptyWeek(linkId, week[1]);
    if (!week[2] && method === 'put') {
      world.weeks[key] = {
        ...saved,
        content: data.content as SavedWeek['content'],
        version: saved.version + 1,
        updatedAt: now(),
      };
      if (status && week[1] > tourWeek && saved.publishedVersion == null)
        status.nextWeekStatus = 'DRAFT';
      return world.weeks[key];
    }
    if (week[2] && method === 'post') {
      const assignmentId = saved.assignmentId ?? `tour-published-${++world.serial}`;
      world.weeks[key] = {
        ...saved,
        assignmentId,
        publishedVersion: saved.version,
        updatedAt: now(),
      };
      const list = (world.assignments[linkId] ??= []);
      if (!list.some((item) => item.id === assignmentId))
        list.push({
          id: assignmentId,
          programId: assignmentId,
          sourceProgramId: null,
          programName: saved.content.program.name,
          weeks: 1,
          startDate: week[1],
          status: week[1] > tourWeek ? 'SCHEDULED' : 'ACTIVE',
          createdAt: now(),
          endedAt: null,
        });
      if (status && week[1] > tourWeek) status.nextWeekStatus = 'SCHEDULED';
      return world.weeks[key];
    }
  }
  throw unavailable();
}

// This adapter is installed only in the tour iframe: the parent app keeps its own API and cache.
export function installCoachTourPreview() {
  if (!isCoachTourFrame()) throw new Error('El tour necesita su pantalla aislada.');
  const world = createWorld();
  const adapter: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const url = new URL(config.url ?? '', 'http://tour.invalid');
    for (const [name, value] of Object.entries((config.params ?? {}) as Record<string, unknown>))
      if (value != null) url.searchParams.set(name, String(value));
    let data: unknown;
    try {
      const body: unknown = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      data =
        method === 'get'
          ? tourRead(world, url.pathname, url.searchParams)
          : tourWrite(world, method, url.pathname, body);
    } catch (cause) {
      throw new AxiosError(
        cause instanceof Error ? cause.message : 'Error en la demo del tour',
        'ERR_TOUR_DEMO',
        config,
      );
    }
    return {
      data: structuredClone(data ?? null),
      status: 200,
      statusText: 'OK',
      headers: new AxiosHeaders(),
      config,
    };
  };
  return api.interceptors.request.use((config) => {
    const path = config.url ?? '';
    const coaching = /^\/(coach|coaching)(\/|$)/.test(path);
    const readOnly = (config.method ?? 'get').toLowerCase() === 'get';
    // Nothing the coach does in the demo may reach the server, whatever screen it comes from.
    if (coaching || (!readOnly && !path.startsWith('/auth/'))) config.adapter = adapter;
    return config;
  });
}

let demoWorld: World | undefined;
/** What the example account answers to a read, for the public demo of the coach's panel. */
export const tourResponse = (path: string) => tourRead((demoWorld ??= createWorld()), path);
