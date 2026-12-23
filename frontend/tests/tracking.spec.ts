import { test, expect } from '@playwright/test';
import { setupAuthMocks } from './helpers/auth';

test.describe('Tracking Page - Seguimiento Semanal & Deltas', () => {
  test.beforeEach(async ({ page }) => {
    // Fijar la fecha para sincronizar con la semana de fixtures (14 oct 2026)
    await page.clock.setFixedTime('2026-10-14T10:00:00Z');
  });

  test('1. Renderizado de cuadrícula semanal y estadísticas: cronología inversa, resumen y días Lun-Dom', async ({
    page,
  }) => {
    await setupAuthMocks(page);

    // Mockeamos dos semanas consecutivas para certificar el orden cronológico inverso
    const customWeightsWeekly = [
      {
        weekStart: '2026-10-05',
        average: 82.0,
        delta: -0.8,
        entries: 4,
        days: [82.5, 82.3, 82.0, 81.8, null, null, null],
      },
      {
        weekStart: '2026-10-12',
        average: 81.2,
        delta: -0.5,
        entries: 3,
        days: [81.5, 81.2, 81.0, null, null, null, null],
      },
    ];

    await page.route('**/api/weights/weekly**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: customWeightsWeekly,
      });
    });

    await page.goto('/tracking');

    await expect(page).toHaveURL(/.*tracking.*/, { timeout: 15000 });
    const container = page.getByRole('region', { name: 'Medias semanales' });
    await expect(container).toBeVisible({ timeout: 15000 });

    // 1. La cifra de arriba es la media de esta semana, con lo que ha cambiado.
    await expect(container.locator('.wk-count')).toContainText('81,2');
    await expect(container).toContainText('−0,8');

    // 2. Los días de esta semana, de lunes a domingo.
    const days = page.locator('.tv-now .tv-day');
    await expect(days).toHaveCount(7);
    const expectedDayNames = ['L 12', 'M 13', 'X 14', 'J 15', 'V 16', 'S 17', 'D 18'];
    for (let i = 0; i < 7; i++) {
      await expect(days.nth(i).locator('.tv-day-name')).toHaveText(expectedDayNames[i]);
    }

    // 3. Las semanas anteriores debajo, cada una con su media y su cambio.
    const pastWeeks = page.locator('.tv-past .tv-ladder > li');
    await expect(pastWeeks).toHaveCount(1);
    const lastWeek = pastWeeks.first().locator('.tv-step');
    await expect(lastWeek.locator('.tv-step-when')).toContainText('5 oct');
    await expect(lastWeek).toContainText('82,0');
    await expect(lastWeek).toContainText('−0,8');
  });

  test('2. Peso, pasos y kcal se combinan y se recuerdan', async ({ page }) => {
    await setupAuthMocks(page);

    await page.goto('/tracking');

    // Peso, Pasos y Kcal se combinan como se quiera; la primera marcada manda.
    const group = page.getByRole('group', { name: /m[eé]tricas mostradas/i });
    await expect(group).toBeVisible({ timeout: 15000 });
    const weight = group.getByRole('button', { name: 'Peso', exact: true });
    const steps = group.getByRole('button', { name: 'Pasos', exact: true });
    const kcal = group.getByRole('button', { name: 'Kcal', exact: true });

    for (const button of [weight, steps, kcal])
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.wk-count')).toContainText('kg');
    const firstDayCell = page.locator('.tv-day').first();
    await expect(firstDayCell).toContainText('81,2');
    await expect(firstDayCell).toContainText('8.500');
    await expect(firstDayCell).toContainText('2.000');

    // Quitar Peso y Pasos deja solo Kcal, que pasa a mandar; la última no se puede quitar.
    await weight.click();
    await steps.click();
    await expect(weight).toHaveAttribute('aria-pressed', 'false');
    await expect(steps).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.wk-count')).toContainText('kcal');
    await expect(firstDayCell).not.toContainText('81,2');
    await kcal.click();
    await expect(kcal).toHaveAttribute('aria-pressed', 'true');

    // Volver a marcar Peso: Peso y Kcal a la vez, y Peso manda otra vez.
    await weight.click();
    await expect(weight).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.wk-count')).toContainText('kg');
    await expect(firstDayCell).toContainText('81,2');
    await expect(firstDayCell).toContainText('2.000');
    await expect(firstDayCell).not.toContainText('8.500');

    // Tras recargar se mantiene la combinación.
    await page.reload();
    const reloaded = page.getByRole('group', { name: /m[eé]tricas mostradas/i });
    await expect(reloaded.getByRole('button', { name: 'Peso', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(reloaded.getByRole('button', { name: 'Pasos', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(reloaded.getByRole('button', { name: 'Kcal', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // En el móvil cada día enseña todas las métricas marcadas, no solo la primera.
    await page.setViewportSize({ width: 390, height: 844 });
    const phoneDay = page.locator('.tv-day').first();
    await expect(phoneDay.getByText('81,2')).toBeVisible();
    await expect(phoneDay.getByText('2.000')).toBeVisible();
  });

  test('3. Modal de edición de día y ajustes delta de peso y pasos', async ({ page }) => {
    await setupAuthMocks(page);

    await page.goto('/tracking');

    // Click en una celda de día abre TrackingEntryModal
    const firstDayCell = page.locator('.tv-day').first();
    await firstDayCell.click();

    const modal = page.locator('.modal-content');
    await expect(modal).toBeVisible();
    await expect(page.getByRole('dialog')).toBeVisible();

    const weightInput = page.locator('#modal-weight-input');
    const stepsInput = page.locator('#modal-steps-input');

    await expect(weightInput).toBeVisible();
    await expect(stepsInput).toBeVisible();

    await expect(weightInput).toHaveValue('81,2');
    await expect(stepsInput).toHaveValue('8.500');

    // Ajustes delta de peso (+0.1, -0.1, +0.5, -0.5)
    const plus01 = modal.getByRole('button', { name: /ajustar peso en \+0[.,]1/i });
    const minus01 = modal.getByRole('button', { name: /ajustar peso en -0[.,]1/i });
    const plus05 = modal.getByRole('button', { name: /ajustar peso en \+0[.,]5/i });
    const minus05 = modal.getByRole('button', { name: /ajustar peso en -0[.,]5/i });

    await plus01.click();
    await expect(weightInput).toHaveValue('81,3');

    await minus01.click();
    await expect(weightInput).toHaveValue('81,2');

    await plus05.click();
    await expect(weightInput).toHaveValue('81,7');

    await minus05.click();
    await expect(weightInput).toHaveValue('81,2');

    // Ajustes delta de pasos (+1000 y +100)
    const plus1000 = modal.getByRole('button', { name: /ajustar pasos en \+1000/i });
    await expect(plus1000).toBeVisible();
    await plus1000.click();
    await expect(stepsInput).toHaveValue('9.500');

    const plus100 = modal.getByRole('button', { name: 'Ajustar pasos en +100', exact: true });
    await expect(plus100).toBeVisible();
    await plus100.click();
    await expect(stepsInput).toHaveValue('9.600');

    // Cancelar con cambios pregunta antes de perderlos y luego cierra sin alterar los datos
    await modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
  });

  test('4. Guardar cambios en celda dispara POST /api/weights y POST /api/steps con toast', async ({
    page,
  }) => {
    await setupAuthMocks(page);

    let savedWeightPayload: { date: string; weight: number } | null = null;
    let savedStepsPayload: { date: string; steps: number } | null = null;

    await page.route(/\/api\/weights(\?.*)?$/, async (route) => {
      if (route.request().method() === 'POST') {
        savedWeightPayload = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          json: { id: 101, ...savedWeightPayload },
        });
      } else {
        await route.fallback();
      }
    });

    await page.route('**/api/steps', async (route) => {
      if (route.request().method() === 'POST') {
        savedStepsPayload = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          json: { id: 102, ...savedStepsPayload },
        });
      } else {
        await route.fallback();
      }
    });

    await page.goto('/tracking');

    const firstDayCell = page.locator('.tv-day').first();
    await firstDayCell.click();

    const modal = page.locator('.modal-content');
    await expect(modal).toBeVisible();

    // Modificar peso (+0.5 -> 81.70) y pasos (+1000 -> 9500)
    await modal.getByRole('button', { name: /ajustar peso en \+0[.,]5/i }).click();
    await modal.getByRole('button', { name: /ajustar pasos en \+1000/i }).click();

    // Guardar cambios
    const saveButton = page.getByRole('button', { name: 'Guardar', exact: true });
    await expect(saveButton).toBeVisible();
    await saveButton.click();

    // Verificar notificación toast
    await expect(page.getByText('Registros guardados')).toBeVisible();

    // Verificar cierre de modal
    await expect(page.getByRole('dialog')).not.toBeVisible();

    // Verificar payloads enviados a las APIs
    expect(savedWeightPayload).toEqual({
      date: '2026-10-12',
      weight: 81.7,
    });
    expect(savedStepsPayload).toEqual({
      date: '2026-10-12',
      steps: 9500,
    });
  });

  test('5. Borrar métricas del día dispara DELETE, muestra toast y limpia celda', async ({
    page,
  }) => {
    await setupAuthMocks(page);

    let deletedWeightDate: string | null = null;
    let deletedStepsDate: string | null = null;
    let metricsDeleted = false;

    await page.route(/\/api\/weights\/(\d{4}-\d{2}-\d{2})/, async (route) => {
      if (route.request().method() === 'DELETE') {
        deletedWeightDate = route.request().url().split('/').pop() || null;
        metricsDeleted = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          json: { message: 'Weight deleted' },
        });
      } else {
        await route.fallback();
      }
    });

    await page.route(/\/api\/steps\/(\d{4}-\d{2}-\d{2})/, async (route) => {
      if (route.request().method() === 'DELETE') {
        deletedStepsDate = route.request().url().split('/').pop() || null;
        metricsDeleted = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          json: { message: 'Steps deleted' },
        });
      } else {
        await route.fallback();
      }
    });

    // Rutas para devolver la celda limpia tras el refetch
    await page.route('**/api/weights/weekly**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: [
          {
            weekStart: '2026-10-12',
            average: metricsDeleted ? null : 81.2,
            delta: metricsDeleted ? null : -0.5,
            entries: metricsDeleted ? 0 : 1,
            days: [metricsDeleted ? null : 81.2, null, null, null, null, null, null],
          },
        ],
      });
    });

    await page.route('**/api/steps/weekly**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: [
          {
            weekStart: '2026-10-12',
            average: metricsDeleted ? null : 8500,
            delta: metricsDeleted ? null : 500,
            days: [metricsDeleted ? null : 8500, null, null, null, null, null, null],
          },
        ],
      });
    });

    await page.goto('/tracking');
    await expect(page.getByRole('region', { name: 'Medias semanales' })).toBeVisible({
      timeout: 15000,
    });

    const firstDayCell = page.locator('.tv-day').first();
    await expect(firstDayCell).toContainText('81,2');
    await expect(firstDayCell).toContainText('8.500');

    await firstDayCell.click();

    const modal = page.locator('.modal-content');
    await expect(modal).toBeVisible();

    // Click en "Borrar día"
    const deleteBtn = page.getByRole('button', { name: /borrar día/i });
    await expect(deleteBtn).toBeVisible();
    await deleteBtn.click();
    const confirmBtn = page.getByRole('button', { name: 'Borrar', exact: true });
    if (await confirmBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await confirmBtn.click();
    }

    // Verificar llamadas DELETE a endpoints
    await expect.poll(() => deletedWeightDate, { timeout: 5000 }).toBe('2026-10-12');
    await expect.poll(() => deletedStepsDate, { timeout: 5000 }).toBe('2026-10-12');

    // Toast 'Registros eliminados'
    await expect(page.getByText('Registros eliminados')).toBeVisible();

    // Modal cerrado
    await expect(page.getByRole('dialog')).not.toBeVisible();

    // Celda queda limpia sin valores numéricos
    await expect(firstDayCell).not.toContainText('81,2');
    await expect(firstDayCell).not.toContainText('8.500');
  });
});
