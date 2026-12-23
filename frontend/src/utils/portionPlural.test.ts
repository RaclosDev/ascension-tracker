import { describe, expect, it } from 'vitest';
import { amountText, portionPlural } from './nutritionHelpers';

describe('portionPlural', () => {
  it.each([
    ['envase', 2, 'envases'],
    ['envase', 1, 'envase'],
    ['envase', 0.5, 'envase'],
    ['rebanada de pan', 3, 'rebanadas de pan'],
    ['ración', 2, 'raciones'],
    ['unidad', 4, 'unidades'],
    ['ud', 2, 'ud'],
    ['nuez', 5, 'nueces'],
  ])('%s × %s', (label, count, text) => expect(portionPlural(label, count)).toBe(text));

  it('names the portions of a logged food', () =>
    expect(amountText(60, { label: 'rebanada', amount: 30 })).toBe('2 rebanadas (60 g)'));
});
