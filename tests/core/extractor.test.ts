// tests/core/extractor.test.ts
import { describe, it, expect } from 'vitest';
import { parseSourceMetadata } from '../../src/core/extractor';

describe('parseSourceMetadata', () => {
  it('parses standard filename', () => {
    const result = parseSourceMetadata('2026-03-17 - Weekly Team Sync-transcript.md');
    expect(result.date).toBe('2026-03-17');
    expect(result.meeting).toBe('Weekly Team Sync');
  });

  it('parses filename without -transcript suffix', () => {
    const result = parseSourceMetadata('2026-03-18 - Engineering Standup.md');
    expect(result.date).toBe('2026-03-18');
    expect(result.meeting).toBe('Engineering Standup');
  });

  it('returns nulls for non-matching filename', () => {
    const result = parseSourceMetadata('random-notes.md');
    expect(result.date).toBeNull();
    expect(result.meeting).toBeNull();
  });

  it('handles path — uses basename only', () => {
    const result = parseSourceMetadata('meetings/2026-03-17 - Standup.md');
    expect(result.date).toBe('2026-03-17');
    expect(result.meeting).toBe('Standup');
  });
});
