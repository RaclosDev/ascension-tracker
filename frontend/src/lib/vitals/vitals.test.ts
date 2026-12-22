import { describe, expect, it, vi } from 'vitest';
import { createVitalsReporter } from './vitals';
import { routeTemplate } from './routeTemplate';
import { DEFAULT_SAMPLE_RATE, sampleRate, shouldSample } from './sampling';

describe('routeTemplate', () => {
  it('quita ids, fechas y tokens de la ruta', () => {
    expect(routeTemplate('/')).toBe('/');
    expect(routeTemplate('/login')).toBe('/login');
    expect(routeTemplate('/entrenador/atletas/3f2a9c1e-77aa/comidas/2026-12-14')).toBe(
      '/entrenador/atletas/:id/comidas/:id',
    );
    expect(routeTemplate('/entrenador/atletas/42/programas/7/adaptar')).toBe(
      '/entrenador/atletas/:id/programas/:id/adaptar',
    );
    expect(routeTemplate('/invitacion/abcdefghij')).toBe('/invitacion/:id');
    expect(routeTemplate('/checkin/xyz')).toBe('/checkin/:id');
    expect(routeTemplate('/entrenador/programas')).toBe('/entrenador/programas');
    expect(routeTemplate('/tracking/pasos/')).toBe('/tracking/pasos');
    expect(routeTemplate('/perfil/Ana.Lopez@example.com')).toBe('/perfil/:id');
  });
});

describe('muestreo', () => {
  it('lee la proporción del entorno y la acota', () => {
    expect(sampleRate(undefined)).toBe(DEFAULT_SAMPLE_RATE);
    expect(sampleRate('')).toBe(DEFAULT_SAMPLE_RATE);
    expect(sampleRate('nada')).toBe(DEFAULT_SAMPLE_RATE);
    expect(sampleRate('0.1')).toBe(0.1);
    expect(sampleRate('3')).toBe(1);
    expect(sampleRate('-1')).toBe(0);
  });

  it('decide con la proporción', () => {
    expect(shouldSample(0)).toBe(false);
    expect(shouldSample(1, () => 0.99)).toBe(true);
    expect(shouldSample(0.5, () => 0.49)).toBe(true);
    expect(shouldSample(0.5, () => 0.5)).toBe(false);
  });
});

describe('createVitalsReporter', () => {
  it('junta las métricas y las manda de una vez, sin datos de la persona', () => {
    const send = vi.fn();
    const reporter = createVitalsReporter({
      endpoint: '/api/vitals',
      route: '/login',
      device: 'mobile',
      send,
    });
    reporter.record({
      name: 'LCP',
      value: 2893.6,
      rating: 'needs-improvement',
      navigationType: 'navigate',
    });
    reporter.record({
      name: 'CLS',
      value: 0.153123,
      rating: 'needs-improvement',
      navigationType: 'navigate',
    });
    reporter.record({ name: 'FCP', value: 900, rating: 'good', navigationType: 'navigate' });
    reporter.flush();
    reporter.flush();

    expect(send).toHaveBeenCalledTimes(1);
    const [url, body] = send.mock.calls[0];
    expect(url).toBe('/api/vitals');
    expect(JSON.parse(body)).toEqual({
      metrics: [
        {
          name: 'LCP',
          value: 2894,
          rating: 'needs-improvement',
          route: '/login',
          nav: 'navigate',
          device: 'mobile',
        },
        {
          name: 'CLS',
          value: 0.1531,
          rating: 'needs-improvement',
          route: '/login',
          nav: 'navigate',
          device: 'mobile',
        },
      ],
    });
  });

  it('manda por sendBeacon como texto plano', () => {
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });
    const reporter = createVitalsReporter({
      endpoint: '/api/vitals',
      route: '/',
      device: 'desktop',
    });
    reporter.record({ name: 'INP', value: 64, rating: 'good', navigationType: 'reload' });
    reporter.flush();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, blob] = sendBeacon.mock.calls[0] as unknown as [string, Blob];
    expect(url).toBe('/api/vitals');
    expect(blob.type).toBe('text/plain;charset=utf-8');
  });
});
