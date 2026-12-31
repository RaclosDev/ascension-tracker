import { describe, expect, it } from 'vitest';
import { exerciseGif, exerciseThumb } from './exerciseThumb';

const DATASET = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset';
const BASE = `${DATASET}/main`;
const FIXED = `${DATASET}/7455efae41b330c265e7cd4b78dfa848e7ce5ebd`;

describe('exerciseThumb', () => {
  it('swaps a dataset GIF for its still JPG, from the version that has it', () => {
    expect(exerciseThumb(`${BASE}/videos/0025-EIeI8Vf.gif`)).toBe(
      `${FIXED}/images/0025-EIeI8Vf.jpg`,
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

describe('exerciseGif', () => {
  it('reads a dataset GIF from the version that has it', () => {
    const fixed = `${FIXED}/videos/0025-EIeI8Vf.gif`;
    expect(exerciseGif(`${BASE}/videos/0025-EIeI8Vf.gif`)).toBe(fixed);
    expect(exerciseGif(fixed)).toBe(fixed);
  });

  it('leaves own images alone', () => {
    const own = 'data:image/jpeg;base64,AAAA';
    expect(exerciseGif(own)).toBe(own);
  });
});
