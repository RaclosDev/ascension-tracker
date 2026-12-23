import { expect, it } from 'vitest';
import { parseTrackingInputs } from './trackingMutations';

it.each(['-1', '1.5', '10abc', '100001', 'Infinity'])(
  'rejects invalid steps %s before any write',
  (steps) => {
    expect(() => parseTrackingInputs('80', steps)).toThrow();
  },
);
it.each(['80abc', 'Infinity', '-1', '19', '351'])('rejects invalid weight %s', (weight) => {
  expect(() => parseTrackingInputs(weight, '100')).toThrow();
});
it('keeps what the day already had, even out of the limits', () => {
  const day = { weight: 19, steps: 200000 };
  expect(parseTrackingInputs('19', '200000', day)).toEqual(day);
});
it('accepts decimal comma and explicit empty values for deletion', () => {
  expect(parseTrackingInputs('80,25', '0')).toEqual({ weight: 80.25, steps: 0 });
  expect(parseTrackingInputs(' ', '')).toEqual({ weight: null, steps: null });
});
