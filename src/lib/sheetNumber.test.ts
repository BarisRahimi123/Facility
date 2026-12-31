import { describe, expect, it } from 'vitest';
import { sheetNumberSort } from './sheetNumber';

describe('sheetNumberSort', () => {
  it('sorts A1.01 before A1.10', () => {
    const sheets = ['A1.10', 'A1.01', 'A2.01'];
    const sorted = [...sheets].sort((a, b) => sheetNumberSort(a).localeCompare(sheetNumberSort(b)));
    expect(sorted).toEqual(['A1.01', 'A1.10', 'A2.01']);
  });
});
