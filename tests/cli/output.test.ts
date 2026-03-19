// tests/cli/output.test.ts
import { describe, it, expect } from 'vitest';
import { formatTable } from '../../src/cli/output/table';
import { formatMarkdown } from '../../src/cli/output/markdown';
import { ActionItem } from '../../src/core/types';

const sampleItem: ActionItem = {
  id: 'ck_001',
  owner: 'Victor',
  action: 'Fix billing bug',
  deadline: '2026-03-18',
  source_file: 'test.md',
  source_meeting: 'War Room',
  source_date: '2026-03-17',
  status: 'open',
  snoozed_until: null,
  drop_reason: null,
  fingerprint: 'abc',
  notes: '',
  created_at: '2026-03-17T09:00:00Z',
  updated_at: '2026-03-17T09:00:00Z',
};

describe('formatTable', () => {
  it('formats a list of items as a table', () => {
    const output = formatTable([sampleItem]);
    expect(output).toContain('ck_001');
    expect(output).toContain('Victor');
    expect(output).toContain('Fix billing bug');
    expect(output).toContain('2026-03-18');
  });

  it('returns empty message for no items', () => {
    const output = formatTable([]);
    expect(output).toContain('No items');
  });
});

describe('formatMarkdown', () => {
  it('formats items as markdown list', () => {
    const output = formatMarkdown([sampleItem]);
    expect(output).toContain('ck_001');
    expect(output).toContain('Victor');
    expect(output).toContain('Fix billing bug');
  });

  it('returns empty message for no items', () => {
    const output = formatMarkdown([]);
    expect(output).toContain('No items');
  });
});
