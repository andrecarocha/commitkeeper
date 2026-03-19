import { describe, it, expect, beforeEach } from 'vitest';
import { Store } from '../../src/core/store';

describe('Store', () => {
  let store: Store;

  beforeEach(() => {
    store = new Store(':memory:');
    store.init();
  });

  describe('init', () => {
    it('creates items and scanned_files tables', () => {
      const item = store.insert({
        owner: 'Victor',
        action: 'Fix billing bug',
        deadline: '2026-03-18',
        source_file: 'test.md',
        source_meeting: 'War Room',
        source_date: '2026-03-17',
        status: 'open',
        snoozed_until: null,
        drop_reason: null,
        fingerprint: 'abc123',
        notes: '',
        created_at: '2026-03-17T14:00:00Z',
        updated_at: '2026-03-17T14:00:00Z',
      });
      expect(item.id).toBe('ck_001');
    });
  });

  describe('nextId', () => {
    it('returns ck_001 for empty DB', () => {
      expect(store.nextId()).toBe('ck_001');
    });

    it('increments sequentially', () => {
      store.insert({
        owner: 'A', action: 'test', deadline: null,
        source_file: null, source_meeting: null, source_date: null,
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp1', notes: '',
        created_at: '2026-03-17T00:00:00Z', updated_at: '2026-03-17T00:00:00Z',
      });
      expect(store.nextId()).toBe('ck_002');
    });
  });

  describe('CRUD', () => {
    it('inserts and retrieves by ID', () => {
      const item = store.insert({
        owner: 'Andre', action: 'Deploy hotfix', deadline: '2026-03-20',
        source_file: 'standup.md', source_meeting: 'Standup', source_date: '2026-03-18',
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp_deploy', notes: '',
        created_at: '2026-03-18T09:00:00Z', updated_at: '2026-03-18T09:00:00Z',
      });
      const retrieved = store.getById(item.id);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.owner).toBe('Andre');
      expect(retrieved!.action).toBe('Deploy hotfix');
    });

    it('updates fields', () => {
      const item = store.insert({
        owner: 'Victor', action: 'Fix bug', deadline: null,
        source_file: null, source_meeting: null, source_date: null,
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp_fix', notes: '',
        created_at: '2026-03-18T09:00:00Z', updated_at: '2026-03-18T09:00:00Z',
      });
      const updated = store.update(item.id, { status: 'done', updated_at: '2026-03-18T10:00:00Z' });
      expect(updated.status).toBe('done');
    });

    it('returns null for nonexistent ID', () => {
      expect(store.getById('ck_999')).toBeNull();
    });

    it('rejects duplicate fingerprints', () => {
      const base = {
        owner: 'A', action: 'test', deadline: null,
        source_file: null, source_meeting: null, source_date: null,
        status: 'open' as const, snoozed_until: null, drop_reason: null,
        fingerprint: 'same_fp', notes: '',
        created_at: '2026-03-18T09:00:00Z', updated_at: '2026-03-18T09:00:00Z',
      };
      store.insert(base);
      expect(() => store.insert(base)).toThrow();
    });
  });

  describe('queries', () => {
    beforeEach(() => {
      // Item 1: overdue
      store.insert({
        owner: 'Victor', action: 'Fix billing', deadline: '2026-03-15',
        source_file: 'a.md', source_meeting: 'A', source_date: '2026-03-14',
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp1', notes: '',
        created_at: '2026-03-14T09:00:00Z', updated_at: '2026-03-14T09:00:00Z',
      });
      // Item 2: due today (2026-03-18)
      store.insert({
        owner: 'Andre', action: 'Deploy hotfix', deadline: '2026-03-18',
        source_file: 'b.md', source_meeting: 'B', source_date: '2026-03-17',
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp2', notes: '',
        created_at: '2026-03-17T09:00:00Z', updated_at: '2026-03-17T09:00:00Z',
      });
      // Item 3: done
      store.insert({
        owner: 'Victor', action: 'Write report', deadline: '2026-03-16',
        source_file: 'c.md', source_meeting: 'C', source_date: '2026-03-15',
        status: 'done', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp3', notes: '',
        created_at: '2026-03-15T09:00:00Z', updated_at: '2026-03-17T09:00:00Z',
      });
      // Item 4: stale (no deadline, old)
      store.insert({
        owner: 'Daniella', action: 'Follow up with legal', deadline: null,
        source_file: 'd.md', source_meeting: 'D', source_date: '2026-03-01',
        status: 'open', snoozed_until: null, drop_reason: null,
        fingerprint: 'fp4', notes: '',
        created_at: '2026-03-01T09:00:00Z', updated_at: '2026-03-01T09:00:00Z',
      });
    });

    it('getOverdue returns items past deadline and open', () => {
      const items = store.getOverdue('2026-03-18');
      expect(items).toHaveLength(1);
      expect(items[0].action).toBe('Fix billing');
    });

    it('getDueOn returns items due on specific date', () => {
      const items = store.getDueOn('2026-03-18');
      expect(items).toHaveLength(1);
      expect(items[0].action).toBe('Deploy hotfix');
    });

    it('getDueThisWeek returns items due within ISO week', () => {
      // 2026-03-18 is a Wednesday. ISO week: Mon 2026-03-16 to Sun 2026-03-22
      const items = store.getDueThisWeek('2026-03-18');
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items.some(i => i.action === 'Deploy hotfix')).toBe(true);
    });

    it('getStale returns old items with no deadline', () => {
      const items = store.getStale(7, '2026-03-18');
      expect(items).toHaveLength(1);
      expect(items[0].owner).toBe('Daniella');
    });

    it('getRecentlyCompleted returns done items within days', () => {
      const items = store.getRecentlyCompleted(3, '2026-03-18');
      expect(items).toHaveLength(1);
      expect(items[0].action).toBe('Write report');
    });

    it('list filters by status', () => {
      const openItems = store.list({ status: 'open' });
      expect(openItems).toHaveLength(3);
      const doneItems = store.list({ status: 'done' });
      expect(doneItems).toHaveLength(1);
    });

    it('list filters by owner', () => {
      const items = store.list({ owner: 'Victor' });
      expect(items).toHaveLength(2);
    });

    it('list filters by overdue (computed)', () => {
      const items = store.list({ status: 'overdue', today: '2026-03-18' });
      expect(items).toHaveLength(1);
      expect(items[0].action).toBe('Fix billing');
    });
  });

  describe('snooze expiry', () => {
    it('expires snoozed items on query', () => {
      store.insert({
        owner: 'Victor', action: 'Snoozed task', deadline: null,
        source_file: null, source_meeting: null, source_date: null,
        status: 'snoozed', snoozed_until: '2026-03-17', drop_reason: null,
        fingerprint: 'fp_snooze', notes: '',
        created_at: '2026-03-15T09:00:00Z', updated_at: '2026-03-15T09:00:00Z',
      });
      const items = store.list({ status: 'open', today: '2026-03-18' });
      expect(items).toHaveLength(1);
      expect(items[0].status).toBe('open');
      expect(items[0].snoozed_until).toBeNull();
    });
  });

  describe('scanned_files', () => {
    it('records and checks file scan status', () => {
      store.recordScan('test.md', 1710700000000);
      expect(store.shouldScan('test.md', 1710700000000)).toBe(false);
      expect(store.shouldScan('test.md', 1710700001000)).toBe(true);
      expect(store.shouldScan('other.md', 1710700000000)).toBe(true);
    });
  });
});
