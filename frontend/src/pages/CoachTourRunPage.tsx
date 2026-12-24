import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import CoachTourOverlay, {
  type TourOverlayHandle,
  type TourPhase,
} from '../components/coach/tour/CoachTourOverlay';
import { onPhone, tourSteps, type CoachTourStep } from '../components/coach/tour/steps';
import { readTourProgress, saveTourProgress } from '../components/coach/tour/progress';
import {
  stepDone,
  stepIsTask,
  stepOnPath,
  typeInto,
  unionRect,
  visibleTarget,
  type TourRect,
} from '../components/coach/tour/engine';
import { DEMO } from '../demo/mode';
import '../styles/coach-tour.css';

/** In the public demo the app hangs from /demo, and the tour's copy of it too. */
const HOME = DEMO ? '/demo/entrenador' : '/entrenador';
const BASE = DEMO ? /^\/demo(?=\/)/ : '';

export default function CoachTourRunPage() {
  const { user } = useAuth();
  return user?.email ? <Run key={user.email} account={user.email} /> : null;
}

/** How long a step keeps bringing back into view what it points at. */
const SETTLING_MS = 2000;

const CONTENT = 'a, button, input, textarea, select, label, table, p, li, h1, h2, h3, img, svg';

const frameRect = (element: Element, outer: DOMRect): TourRect => {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left + outer.left,
    top: rect.top + outer.top,
    width: rect.width,
    height: rect.height,
  };
};

/**
 * Walks one step on the real screens inside the frame: takes the app to where the step starts,
 * follows what it points at frame by frame and tells when the coach has done what it asks.
 */
function useTourStep(
  frame: React.RefObject<HTMLIFrameElement | null>,
  overlay: React.RefObject<TourOverlayHandle | null>,
  step: CoachTourStep,
  epoch: number,
  /** How long a step may take to find what it points at before it gives up. */
  patience: number,
  onDone: () => void,
) {
  const [state, setState] = useState<{ step: string; phase: TourPhase }>({
    step: '',
    phase: 'opening',
  });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const auto = useRef<() => void>(() => undefined);
  useEffect(() => {
    const started = performance.now();
    const clicked = new Set<string>();
    const task = stepIsTask(step);
    let raf = 0;
    let lastNavigate = 0;
    let lastSeen = started;
    let scrolled: Element | null = null;
    let settled = false;
    let before: string | null = null;
    let finished = false;
    let already = false;
    let frames = 0;
    let found: { target: HTMLElement | null; room: HTMLElement[]; keep: HTMLElement[] } | null =
      null;
    let settledAt = 0;
    let typed = '';
    let typedAt = 0;
    let drawn = '';
    const phase = (next: TourPhase) =>
      setState((previous) =>
        previous.step === step.id && previous.phase === next
          ? previous
          : { step: step.id, phase: next },
      );
    const draw = (hole: TourRect | null, spot: TourRect | null, keep: TourRect[]) => {
      const key = JSON.stringify([hole, spot, keep]);
      if (key === drawn) return;
      drawn = key;
      overlay.current?.layout(hole, spot, keep);
    };
    auto.current = () => {
      const doc = frame.current?.contentDocument;
      const target = doc && visibleTarget(doc, step.auto ?? step.target ?? '');
      if (!target) return;
      if (step.fill !== undefined) typeInto(target, step.fill);
      else target.click();
    };
    function tick() {
      raf = requestAnimationFrame(tick);
      if (finished) return;
      const iframe = frame.current;
      const doc = iframe?.contentDocument;
      const child = iframe?.contentWindow;
      if (!iframe || !doc || !child || !doc.body) return;
      // Looking things up in the page is the costly part: two frames out of three only follow
      // what is already found, so the highlight stays glued to the page while it scrolls.
      if (settled && found && ++frames % 3 !== 0 && (found.target?.isConnected ?? true)) {
        measure(iframe);
        return;
      }
      const now = performance.now();
      const path = child.location.pathname.replace(BASE, '') + child.location.search;
      // Once the step is under way the coach's own clicks move the app: it is not dragged back.
      if (!settled) {
        if (!stepOnPath(step, path) && step.path) {
          if (now - lastNavigate > 600) {
            child.postMessage(
              { type: 'coach-tour:navigate', path: step.path },
              window.location.origin,
            );
            lastNavigate = now;
          }
          return;
        }
        for (const action of step.prepare ?? []) {
          if (visibleTarget(doc, action.until)) continue;
          const control = visibleTarget(doc, action.click);
          if (control && !control.matches(':disabled') && !clicked.has(action.click)) {
            clicked.add(action.click);
            control.click();
          }
          if (now - started > patience) phase('error');
          return;
        }
      }
      // Someone typing is not done at the first letter: the guide waits for them to stop.
      if (step.fill !== undefined && step.watch && settled) {
        const value = step.watch(doc);
        if (value !== typed) {
          typed = value;
          typedAt = now;
        }
      }
      // A screen still drawing itself changes on its own: what counts as «before» waits for it.
      if (settled && step.watch && now - settledAt < 300) before = step.watch(doc);
      const writing = step.fill !== undefined && now - typedAt < 1100;
      if (task && settled && !already && !writing && stepDone(step, doc, path, before)) {
        finished = true;
        phase('done');
        done.current();
        return;
      }
      const target = step.target ? visibleTarget(doc, step.target) : null;
      if (step.target && !target) {
        // The sheet can close under the step when the screen behind it finishes loading.
        if ((!settled || now - lastSeen > 700) && step.target.includes('data-tour-nav'))
          visibleTarget(doc, '[aria-label="Más opciones"][aria-expanded="false"]')?.click();
        // The athlete's sections are a row that slides: the one asked for may be past the edge.
        if (step.target.includes('data-athlete-nav'))
          doc.querySelector(step.target)?.scrollIntoView({ block: 'nearest', inline: 'center' });
        // A task that took the app somewhere unexpected starts over from where it began.
        if (settled && now - lastSeen > 4000) {
          settled = false;
          clicked.clear();
          lastSeen = now;
        }
        // Nothing left to point at because the task was done on an earlier visit.
        if (!settled && task && stepDone({ ...step, watch: undefined }, doc, path, null)) {
          settled = true;
          already = true;
          phase('already');
          found = { target: null, room: [], keep: [] };
          draw(null, null, []);
          return;
        }
        if (!settled && now - started > patience) phase('error');
        return;
      }
      lastSeen = now;
      // The screen can still move after the step is found: a panel that opens late takes it elsewhere.
      if (target && (scrolled !== target || (settled && now - settledAt < SETTLING_MS))) {
        scrolled = target;
        const rect = target.getBoundingClientRect();
        const view = child.innerHeight;
        if (rect.top < 8 || rect.bottom > view - 8)
          target.scrollIntoView({
            block: rect.height > view * 0.7 || window.innerWidth < 640 ? 'start' : 'center',
            inline: 'nearest',
            behavior: 'instant',
          });
      }
      if (!settled) {
        settled = true;
        settledAt = now;
        before = step.watch ? step.watch(doc) : null;
        // Coming back to a task already done, there is nothing to wait for.
        already = task && stepDone({ ...step, watch: undefined }, doc, path, null);
        phase(already ? 'already' : 'ready');
      }
      const find = (selectors: string[] = []) =>
        selectors.flatMap((selector) => visibleTarget(doc, selector) ?? []);
      found = { target: target ?? null, room: find(step.room), keep: find(step.keep) };
      measure(iframe);
    }
    /** Draws the highlight around what was last found: cheap enough for every frame. */
    function measure(iframe: HTMLIFrameElement) {
      if (!found) return;
      const outer = iframe.getBoundingClientRect();
      const rects = [found.target, ...found.room].flatMap((element) =>
        element ? [frameRect(element, outer)] : [],
      );
      const pad = step.pad ?? 6;
      // Air around a box, without leaving the frame.
      const padded = (rect: TourRect | null) => {
        if (!rect) return null;
        const left = Math.max(outer.left + 2, rect.left - pad);
        const top = Math.max(outer.top + 2, rect.top - pad);
        return {
          left,
          top,
          width: Math.min(rect.left + rect.width + pad, outer.right - 2) - left,
          height: Math.min(rect.top + rect.height + pad, outer.bottom - 2) - top,
        };
      };
      const spot = padded(found.target ? rects[0] : null);
      const hole = padded(unionRect(rects));
      draw(
        hole,
        spot,
        found.keep.map((element) => frameRect(element, outer)),
      );
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frame, overlay, step, epoch, patience]);
  return { phase: state.step === step.id ? state.phase : ('opening' as const), auto };
}

function Run({ account }: { account: string }) {
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const overlay = useRef<TourOverlayHandle>(null);
  const [route] = useState(() => readTourProgress(account)?.route);
  // The route is fixed when the tour opens: a phone turned on its side keeps its steps.
  const [width] = useState(() => window.innerWidth);
  const phone = onPhone(width);
  const [steps] = useState(() => tourSteps(route, width));
  const [index, setIndex] = useState(() =>
    Math.min(readTourProgress(account)?.step ?? 0, steps.length - 1),
  );
  const [epoch, setEpoch] = useState(0);
  const advance = useRef(0);
  const go = useCallback((next: number) => {
    window.clearTimeout(advance.current);
    setIndex(next);
  }, []);
  const last = index === steps.length - 1;
  const { phase, auto } = useTourStep(
    frame,
    overlay,
    steps[index],
    epoch,
    phone ? 5000 : 15000,
    () => {
      // A beat to see what the click did before the guide moves on.
      if (!last) advance.current = window.setTimeout(() => setIndex(index + 1), 550);
    },
  );
  useEffect(() => () => window.clearTimeout(advance.current), []);
  // The guide is written for the desktop screens. On a phone, a step whose screen is laid out
  // another way is left out instead of stopping the tour.
  useEffect(() => {
    if (phone && phase === 'error' && !last) setIndex(index + 1);
  }, [phone, phase, last, index]);
  useEffect(() => {
    saveTourProgress(account, { status: 'started', step: index, route });
  }, [account, index, route]);
  return (
    <div className="coach-tour-run">
      <iframe
        ref={frame}
        data-coach-tour="v2"
        src={HOME}
        title="La aplicación del entrenador con una cuenta de ejemplo"
        onLoad={() => setEpoch((value) => value + 1)}
      />
      <CoachTourOverlay
        ref={overlay}
        steps={steps}
        index={index}
        phase={phase}
        go={go}
        auto={() => auto.current()}
        busy={(box) => {
          const doc = frame.current?.contentDocument;
          const outer = frame.current?.getBoundingClientRect();
          if (!doc || !outer) return 0;
          let hits = 0;
          for (let column = 0; column < 5; column++)
            for (let row = 0; row < 4; row++) {
              const element = doc.elementFromPoint(
                box.left - outer.left + (box.width * (column + 0.5)) / 5,
                box.top - outer.top + (box.height * (row + 0.5)) / 4,
              );
              // A box with nothing but boxes inside is background; anything else is content.
              if (element && (element.childElementCount === 0 || element.closest(CONTENT))) hits++;
            }
          return hits / 20;
        }}
        scroll={(x, y, delta) => {
          const doc = frame.current?.contentDocument;
          const outer = frame.current?.getBoundingClientRect();
          if (!doc || !outer) return;
          let element = doc.elementFromPoint(x - outer.left, y - outer.top);
          while (element && element.scrollHeight <= element.clientHeight + 1)
            element = element.parentElement;
          (element ?? doc.scrollingElement)?.scrollBy({ top: delta });
        }}
        close={(completed) => {
          saveTourProgress(account, {
            status: completed ? 'completed' : 'started',
            step: completed ? 0 : index,
            route,
          });
          navigate('/entrenador/guia');
        }}
        retry={() => {
          if (frame.current) frame.current.src = HOME;
          setEpoch((value) => value + 1);
        }}
      />
    </div>
  );
}
