import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { lazyWithRetry, isChunkLoadError, resetFailedChunks } from '../utils/lazyWithRetry';
import ErrorBoundary from '../components/ErrorBoundary';

describe('lazyWithRetry and Deployment Resilience', () => {
  const originalLocation = window.location;

  let reloadMock = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    reloadMock = vi.fn();
    resetFailedChunks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        reload: reloadMock,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders lazy component successfully when factory resolves', async () => {
    const MockComponent = () => <div>Dashboard Loaded</div>;
    const LazyComp = lazyWithRetry(() => Promise.resolve({ default: MockComponent }));

    render(
      <Suspense fallback={<div>Loading...</div>}>
        <LazyComp />
      </Suspense>,
    );

    expect(await screen.findByText('Dashboard Loaded')).toBeDefined();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('renders a loaded component when session storage is denied', async () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
    const LazyComp = lazyWithRetry(async () => ({ default: () => <div>Available offline</div> }));
    render(
      <ErrorBoundary>
        <Suspense fallback="Loading">
          <LazyComp />
        </Suspense>
      </ErrorBoundary>,
    );
    expect(await screen.findByText('Available offline')).toBeDefined();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('offers manual recovery without a reload loop when storage is denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('Denied', 'SecurityError');
      });
    }
    const LazyComp = lazyWithRetry(vi.fn().mockRejectedValue(new Error('Loading chunk failed')));
    render(
      <ErrorBoundary>
        <Suspense fallback="Loading">
          <LazyComp />
        </Suspense>
      </ErrorBoundary>,
    );
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeDefined();
    // Outside the app's frame there is no menu: the notice brings its own way out.
    expect(screen.getByRole('link', { name: 'Ir al inicio' }).getAttribute('href')).toBe('/');
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('detects MIME type error on chunk failure and automatically reloads window', async () => {
    const mimeError = new Error(
      "Failed to fetch dynamically imported module: 'text/html' is not a valid JavaScript MIME type.",
    );
    const failingFactory = vi.fn().mockRejectedValue(mimeError);

    const LazyComp = lazyWithRetry(failingFactory);

    render(
      <ErrorBoundary>
        <Suspense fallback={<div>Loading...</div>}>
          <LazyComp />
        </Suspense>
      </ErrorBoundary>,
    );

    // Give microtask loop time to process rejection
    await new Promise((r) => setTimeout(r, 50));

    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('ascension_chunk_reload_lock')).toBe('true');
  });

  it('recognizes _result.default Safari JavaScriptCore TypeError as chunk load error', () => {
    expect(
      isChunkLoadError("TypeError: undefined is not an object (evaluating 'e._result.default')"),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new Error("TypeError: Cannot read properties of undefined (reading 'default')"),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new Error('Failed to load component chunk: invalid module or missing default export'),
      ),
    ).toBe(true);
  });

  it('offers the new version instead of reloading when a piece of the screen is missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Camera = lazyWithRetry(
      () =>
        Promise.reject<{ default: () => null }>(
          new Error('Failed to fetch dynamically imported module'),
        ),
      { piece: true },
    );
    render(
      <>
        <input defaultValue="Arroz" />
        <ErrorBoundary piece>
          <Suspense fallback="Loading">
            <Camera />
          </Suspense>
        </ErrorBoundary>
      </>,
    );

    expect(await screen.findByText('Hay una versión nueva')).toBeDefined();
    expect(screen.getByDisplayValue('Arroz')).toBeDefined();
    expect(reloadMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recargar' }));
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('reloads when factory resolves with missing default export', async () => {
    const invalidFactory = vi.fn().mockResolvedValue({});
    const LazyComp = lazyWithRetry(invalidFactory);

    render(
      <ErrorBoundary>
        <Suspense fallback={<div>Loading...</div>}>
          <LazyComp />
        </Suspense>
      </ErrorBoundary>,
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('ascension_chunk_reload_lock')).toBe('true');
  });

  it('without a network says so, keeps the menu and opens the screen when the network returns', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    const factory = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module: /a.js'))
      .mockResolvedValue({ default: () => <p>Seguimiento</p> });
    const Screen = lazyWithRetry(factory);
    render(
      <>
        <nav>menú</nav>
        <ErrorBoundary resetKey="/tracking">
          <Suspense fallback="Loading">
            <Screen />
          </Suspense>
        </ErrorBoundary>
      </>,
    );
    expect(await screen.findByText('Esta pantalla necesita conexión')).toBeDefined();
    expect(screen.getByText('menú')).toBeDefined();
    expect(reloadMock).not.toHaveBeenCalled();
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('Seguimiento')).toBeDefined();
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('an error on one screen goes away on another one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('boom');
    };
    const view = render(
      <ErrorBoundary resetKey="/a">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Algo salió mal.')).toBeDefined();
    view.rerender(
      <ErrorBoundary resetKey="/b">
        <p>otra pantalla</p>
      </ErrorBoundary>,
    );
    expect(await screen.findByText('otra pantalla')).toBeDefined();
  });

  it('tries a failed screen again from its button', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    const Screen = lazyWithRetry(
      vi
        .fn()
        .mockRejectedValueOnce(new Error('Loading chunk 3 failed'))
        .mockResolvedValue({ default: () => <p>abierta</p> }),
    );
    render(
      <ErrorBoundary resetKey="/a">
        <Suspense fallback="Loading">
          <Screen />
        </Suspense>
      </ErrorBoundary>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('abierta')).toBeDefined();
  });
});
