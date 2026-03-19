// tests/core/deduplicator.test.ts
import { describe, it, expect } from 'vitest';
import { fingerprint, normalize } from '../../src/core/deduplicator';

describe('normalize', () => {
  it('lowercases and trims', () => {
    expect(normalize('  Alice  ')).toBe('alice');
  });
  it('collapses whitespace', () => {
    expect(normalize('fix  the   bug')).toBe('fix the bug');
  });
  it('strips punctuation', () => {
    expect(normalize('Fix billing bug!')).toBe('fix billing bug');
  });
});

describe('fingerprint', () => {
  it('generates consistent hash', () => {
    const fp1 = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.5, sourceContext: 'different' }, 'test.md');
    expect(fp1).toBe(fp2);
  });
  it('differs for different owners', () => {
    const fp1 = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'Bob', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    expect(fp1).not.toBe(fp2);
  });
  it('differs for different source files', () => {
    const fp1 = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'a.md');
    const fp2 = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'b.md');
    expect(fp1).not.toBe(fp2);
  });
  it('is case-insensitive', () => {
    const fp1 = fingerprint({ owner: 'Alice', action: 'Fix Bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'alice', action: 'fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    expect(fp1).toBe(fp2);
  });
  it('uses "manual" for null source file', () => {
    const fp = fingerprint({ owner: 'Alice', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, null);
    expect(fp).toBeTruthy();
    expect(fp.length).toBe(16);
  });
});
