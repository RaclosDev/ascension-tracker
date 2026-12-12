import { describe, expect, it } from 'vitest';
import { readDecimal, showDecimal } from './decimalText';

describe('decimalText', () => {
  it('enseña los decimales con coma', () => {
    expect(showDecimal('52.5')).toBe('52,5');
    expect(showDecimal(109.5)).toBe('109,5');
    expect(showDecimal('80')).toBe('80');
    expect(showDecimal(null)).toBe('');
    expect(showDecimal(undefined)).toBe('');
  });

  it('guarda con punto lo escrito con coma o con punto', () => {
    expect(readDecimal('52,5')).toBe('52.5');
    expect(readDecimal('52.5')).toBe('52.5');
    expect(readDecimal('52,')).toBe('52.');
    expect(readDecimal('')).toBe('');
  });

  it('rechaza lo que no es una cifra', () => {
    expect(readDecimal('5a')).toBeNull();
    expect(readDecimal('1,2,3')).toBeNull();
    expect(readDecimal('-3')).toBeNull();
  });
});
