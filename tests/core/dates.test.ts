// tests/core/dates.test.ts
import { describe, it, expect } from 'vitest';
import { resolveDate } from '../../src/core/dates';

describe('resolveDate', () => {
  // Anchor: 2026-03-17 (Tuesday)

  it('returns null for null input', () => {
    expect(resolveDate(null, '2026-03-17')).toBeNull();
  });

  it('passes through ISO dates', () => {
    expect(resolveDate('2026-03-20', '2026-03-17')).toBe('2026-03-20');
  });

  it('resolves "March 20" to absolute date', () => {
    expect(resolveDate('March 20', '2026-03-17')).toBe('2026-03-20');
  });

  it('resolves "by Friday"', () => {
    expect(resolveDate('by Friday', '2026-03-17')).toBe('2026-03-20');
  });

  it('resolves "before Friday"', () => {
    expect(resolveDate('before Friday', '2026-03-17')).toBe('2026-03-20');
  });

  it('resolves "tomorrow"', () => {
    expect(resolveDate('tomorrow', '2026-03-17')).toBe('2026-03-18');
  });

  it('resolves "end of week"', () => {
    expect(resolveDate('end of week', '2026-03-17')).toBe('2026-03-20');
  });

  it('resolves "next week"', () => {
    expect(resolveDate('next week', '2026-03-17')).toBe('2026-03-23');
  });

  it('returns null if unrecognized', () => {
    expect(resolveDate('whenever', '2026-03-17')).toBeNull();
  });

  it('uses today as fallback anchor when source_date is null', () => {
    const result = resolveDate('tomorrow', null);
    expect(result).toBeTruthy();
  });
});
