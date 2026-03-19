import Database from 'better-sqlite3';
import type { ActionItem, ListFilters } from './types';

type InsertPayload = Omit<ActionItem, 'id'>;
type UpdatePayload = Partial<Omit<ActionItem, 'id'>>;

const CREATE_ITEMS_TABLE = `
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    action TEXT NOT NULL,
    deadline TEXT,
    source_file TEXT,
    source_meeting TEXT,
    source_date TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    snoozed_until TEXT,
    drop_reason TEXT,
    fingerprint TEXT,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

const CREATE_SCANNED_FILES_TABLE = `
  CREATE TABLE IF NOT EXISTS scanned_files (
    file_path TEXT PRIMARY KEY,
    mtime_ms INTEGER NOT NULL,
    last_scanned TEXT NOT NULL
  );
`;

export class Store {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    // Enable WAL mode for better concurrency (skip for in-memory)
    if (dbPath !== ':memory:') {
      this.db.pragma('journal_mode = WAL');
    }
  }

  init(): void {
    this.db.exec(CREATE_ITEMS_TABLE);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_items_deadline ON items(deadline);`);
    this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_items_fingerprint ON items(fingerprint);`);
    this.db.exec(CREATE_SCANNED_FILES_TABLE);
  }

  nextId(): string {
    const row = this.db.prepare(
      `SELECT MAX(CAST(SUBSTR(id, 4) AS INTEGER)) AS max_num FROM items`
    ).get() as { max_num: number | null };
    const next = (row.max_num ?? 0) + 1;
    return `ck_${String(next).padStart(3, '0')}`;
  }

  insert(payload: InsertPayload): ActionItem {
    const id = this.nextId();
    const item: ActionItem = { id, ...payload };
    this.db.prepare(`
      INSERT INTO items (
        id, owner, action, deadline, source_file, source_meeting, source_date,
        status, snoozed_until, drop_reason, fingerprint, notes, created_at, updated_at
      ) VALUES (
        @id, @owner, @action, @deadline, @source_file, @source_meeting, @source_date,
        @status, @snoozed_until, @drop_reason, @fingerprint, @notes, @created_at, @updated_at
      )
    `).run(item);
    return item;
  }

  getById(id: string): ActionItem | null {
    const row = this.db.prepare(`SELECT * FROM items WHERE id = ?`).get(id);
    return row ? (row as ActionItem) : null;
  }

  update(id: string, fields: UpdatePayload): ActionItem {
    const keys = Object.keys(fields) as (keyof UpdatePayload)[];
    if (keys.length === 0) {
      const existing = this.getById(id);
      if (!existing) throw new Error(`Item ${id} not found`);
      return existing;
    }
    const setClauses = keys.map(k => `${k} = @${k}`).join(', ');
    this.db.prepare(`UPDATE items SET ${setClauses} WHERE id = @id`).run({ ...fields, id });
    const updated = this.getById(id);
    if (!updated) throw new Error(`Item ${id} not found after update`);
    return updated;
  }

  private expireSnoozed(today: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE items
      SET status = 'open', snoozed_until = NULL, updated_at = ?
      WHERE status = 'snoozed' AND snoozed_until <= ?
    `).run(now, today);
  }

  list(filters: ListFilters = {}): ActionItem[] {
    const today = filters.today ?? new Date().toISOString().slice(0, 10);
    this.expireSnoozed(today);

    if (filters.status === 'overdue') {
      const conditions: string[] = [
        `status = 'open'`,
        `deadline IS NOT NULL`,
        `deadline < ?`,
      ];
      const params: unknown[] = [today];
      if (filters.owner) {
        conditions.push(`owner = ?`);
        params.push(filters.owner);
      }
      return this.db.prepare(
        `SELECT * FROM items WHERE ${conditions.join(' AND ')} ORDER BY deadline ASC`
      ).all(...params) as ActionItem[];
    }

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.status) {
      conditions.push(`status = ?`);
      params.push(filters.status);
    }
    if (filters.owner) {
      conditions.push(`owner = ?`);
      params.push(filters.owner);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(
      `SELECT * FROM items ${where} ORDER BY created_at ASC`
    ).all(...params) as ActionItem[];
  }

  getOverdue(today: string): ActionItem[] {
    this.expireSnoozed(today);
    return this.db.prepare(`
      SELECT * FROM items
      WHERE status = 'open' AND deadline IS NOT NULL AND deadline < ?
      ORDER BY deadline ASC
    `).all(today) as ActionItem[];
  }

  getDueOn(date: string): ActionItem[] {
    this.expireSnoozed(date);
    return this.db.prepare(`
      SELECT * FROM items
      WHERE status = 'open' AND deadline = ?
      ORDER BY owner ASC
    `).all(date) as ActionItem[];
  }

  getDueThisWeek(today: string): ActionItem[] {
    this.expireSnoozed(today);
    const { weekStart, weekEnd } = isoWeekBounds(today);
    return this.db.prepare(`
      SELECT * FROM items
      WHERE status = 'open' AND deadline IS NOT NULL
        AND deadline >= ? AND deadline <= ?
      ORDER BY deadline ASC
    `).all(weekStart, weekEnd) as ActionItem[];
  }

  getStale(thresholdDays: number, today: string): ActionItem[] {
    this.expireSnoozed(today);
    const cutoff = subtractDays(today, thresholdDays);
    return this.db.prepare(`
      SELECT * FROM items
      WHERE status = 'open' AND deadline IS NULL AND updated_at <= ?
      ORDER BY updated_at ASC
    `).all(cutoff + 'T23:59:59Z') as ActionItem[];
  }

  getRecentlyCompleted(days: number, today: string): ActionItem[] {
    this.expireSnoozed(today);
    const cutoff = subtractDays(today, days);
    return this.db.prepare(`
      SELECT * FROM items
      WHERE status = 'done' AND updated_at >= ?
      ORDER BY updated_at DESC
    `).all(cutoff + 'T00:00:00Z') as ActionItem[];
  }

  getItemsInPeriod(start: string, end: string, owner?: string): ActionItem[] {
    if (owner) {
      return this.db.prepare(`
        SELECT * FROM items
        WHERE created_at >= ? AND created_at <= ? AND owner = ?
        ORDER BY created_at ASC
      `).all(start + 'T00:00:00Z', end + 'T23:59:59Z', owner) as ActionItem[];
    }
    return this.db.prepare(`
      SELECT * FROM items
      WHERE created_at >= ? AND created_at <= ?
      ORDER BY created_at ASC
    `).all(start + 'T00:00:00Z', end + 'T23:59:59Z') as ActionItem[];
  }

  recordScan(filePath: string, mtimeMs: number): void {
    const lastScanned = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO scanned_files (file_path, mtime_ms, last_scanned)
      VALUES (?, ?, ?)
      ON CONFLICT(file_path) DO UPDATE SET mtime_ms = excluded.mtime_ms, last_scanned = excluded.last_scanned
    `).run(filePath, mtimeMs, lastScanned);
  }

  shouldScan(filePath: string, mtimeMs: number): boolean {
    const row = this.db.prepare(
      `SELECT mtime_ms FROM scanned_files WHERE file_path = ?`
    ).get(filePath) as { mtime_ms: number } | undefined;
    if (!row) return true;
    return row.mtime_ms !== mtimeMs;
  }

  close(): void {
    this.db.close();
  }
}

// --- Helpers ---

function isoWeekBounds(dateStr: string): { weekStart: string; weekEnd: string } {
  const d = new Date(dateStr + 'T00:00:00Z');
  // ISO weekday: Mon=1 ... Sun=7
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const isoDay = dow === 0 ? 7 : dow; // convert to ISO (1-7)
  const msPerDay = 86400000;
  const mondayMs = d.getTime() - (isoDay - 1) * msPerDay;
  const sundayMs = mondayMs + 6 * msPerDay;
  const weekStart = new Date(mondayMs).toISOString().slice(0, 10);
  const weekEnd = new Date(sundayMs).toISOString().slice(0, 10);
  return { weekStart, weekEnd };
}

function subtractDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
