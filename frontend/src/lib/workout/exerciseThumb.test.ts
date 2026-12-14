import { describe, expect, it } from 'vitest';
import { exerciseThumb } from './exerciseThumb';

const BASE = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main';

describe('exerciseThumb', () => {
  it('swaps a dataset GIF for its still JPG', () => {
    expect(exerciseThumb(`${BASE}/videos/0025-EIeI8Vf.gif`)).toBe(
      `${BASE}/images/0025-EIeI8Vf.jpg`,
    );
  });

  it('leaves own images and other addresses alone', () => {
    const own = 'data:image/jpeg;base64,AAAA';
    expect(exerciseThumb(own)).toBe(own);
    expect(exerciseThumb('https://example.com/videos/x.gif')).toBe(
      'https://example.com/videos/x.gif',
    );
  });

  it('returns undefined without an address', () => {
    expect(exerciseThumb(undefined)).toBeUndefined();
    expect(exerciseThumb(null)).toBeUndefined();
    expect(exerciseThumb('')).toBeUndefined();
  });
});
