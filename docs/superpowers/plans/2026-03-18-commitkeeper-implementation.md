# CommitKeeper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a CLI tool that extracts action items from meeting transcripts, tracks them in SQLite, and surfaces overdue/stale commitments.

**Architecture:** Monolith TypeScript/Node.js CLI. Core modules (store, extractor, deduplicator, dates) are pure logic with no CLI dependency. CLI layer is thin Commander.js commands that call core and format output. Two extraction backends: regex heuristics and Claude Code (`claude -p`).

**Tech Stack:** TypeScript, Commander.js, better-sqlite3, chalk, js-yaml, glob, vitest

**Spec:** `docs/superpowers/specs/2026-03-18-commitkeeper-design.md`

---

## File Map

| File | Responsibility |
|------|---------------|
| `package.json` | Dependencies, scripts, bin entry |
| `tsconfig.json` | TypeScript config (CJS output) |
| `vitest.config.ts` | Test runner config |
| `bin/commitkeeper.ts` | Shebang entrypoint |
| `src/core/types.ts` | All shared types and interfaces |
| `src/core/store.ts` | SQLite CRUD, queries, ID generation, snooze expiry |
| `src/core/dates.ts` | Relative → absolute date resolution |
| `src/core/deduplicator.ts` | Fingerprinting + normalize + dedup |
| `src/core/extractor.ts` | Orchestrator: picks extractor by mode, runs extraction |
| `src/extractors/heuristic.ts` | Regex-based action item extraction |
| `src/extractors/claude-code.ts` | Claude Code CLI extraction |
| `src/config.ts` | Load/save .commitkeeper.yaml |
| `src/cli/index.ts` | Commander.js program, register all commands |
| `src/cli/commands/init.ts` | init command |
| `src/cli/commands/scan.ts` | scan command |
| `src/cli/commands/add.ts` | add command |
| `src/cli/commands/done.ts` | done command |
| `src/cli/commands/drop.ts` | drop command |
| `src/cli/commands/snooze.ts` | snooze command |
| `src/cli/commands/list.ts` | list command |
| `src/cli/commands/digest.ts` | digest command |
| `src/cli/commands/report.ts` | report command |
| `src/cli/commands/config.ts` | config get/set command |
| `src/cli/output/table.ts` | chalk terminal table formatter |
| `src/cli/output/markdown.ts` | markdown formatter |
| `tests/fixtures/sample-transcript.md` | War room transcript fixture |
| `tests/fixtures/sample-standup.md` | Standup transcript fixture |
| `.commitkeeper.yaml.example` | Example config file |

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `bin/commitkeeper.ts`, `.commitkeeper.yaml.example`

- [ ] **Step 1: Initialize npm project and install dependencies**

```bash
cd /Users/nuvemshop/git/commitkeeper-claude
npm init -y
npm install commander better-sqlite3 chalk js-yaml glob
npm install -D typescript vitest tsx @types/better-sqlite3 @types/js-yaml @types/node
```

- [ ] **Step 2: Configure package.json**

Set in `package.json`:
```json
{
  "name": "commitkeeper",
  "version": "0.1.0",
  "description": "Never lose a meeting action item again",
  "type": "commonjs",
  "main": "dist/cli/index.js",
  "bin": {
    "commitkeeper": "dist/bin/commitkeeper.js"
  },
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest",
    "dev": "tsc --watch"
  },
  "engines": {
    "node": ">=18"
  }
}
```

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "outDir": "dist",
    "rootDir": ".",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*", "bin/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 4: Create vitest.config.ts**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: '.',
    include: ['tests/**/*.test.ts'],
  },
});
```

- [ ] **Step 5: Create bin/commitkeeper.ts**

```typescript
#!/usr/bin/env node
require('../src/cli/index');
```

Note: At runtime this file lives at `dist/bin/commitkeeper.js`, so `../src/cli/index` resolves to `dist/src/cli/index.js`.

- [ ] **Step 6: Create .commitkeeper.yaml.example**

```yaml
scan:
  patterns:
    - "Granola/Transcripts/**/*.md"
    - "Granola/Meetings/**/*.md"
  exclude:
    - "**/template.md"
extraction:
  mode: heuristic  # heuristic | claude-code | hybrid
owners:
  aliases: {}
stale_threshold_days: 7
digest:
  default_format: table  # table | markdown
```

- [ ] **Step 7: Create test fixtures**

Create `tests/fixtures/sample-transcript.md`:
```markdown
# 2026-03-17 - KE/SE War Room

**Attendees:** Victor, Andre, Daniella

## Discussion

Victor mentioned that the billing dashboard is down for some users. Andre said he would look into it.

Action item: Victor to fix 5 Urgent SLA-breaching tickets in QP Billing by March 18th.

Daniella will follow up with legal about the compliance review.

Andre to deploy the hotfix before end of week.

TODO: Review the new onboarding flow - Andre

- [ ] Schedule post-mortem for Friday - Victor

I'll handle the migration scripts tomorrow. — Daniella
```

Create `tests/fixtures/sample-standup.md`:
```markdown
# 2026-03-18 - Engineering Standup

**Attendees:** Andre, Victor

## Updates

Andre: Finished the API refactor yesterday. Will review PR #423 today.

Victor: Still working on billing fix. Andre to help with the database migration by Wednesday.

AI: Victor to update the status page before noon.

- [ ] Andre to write tests for the new endpoint
```

- [ ] **Step 8: Create src/core/types.ts with all shared types**

```typescript
export interface ActionItem {
  id: string;
  owner: string;
  action: string;
  deadline: string | null;
  source_file: string | null;
  source_meeting: string | null;
  source_date: string | null;
  status: 'open' | 'done' | 'dropped' | 'snoozed';
  snoozed_until: string | null;
  drop_reason: string | null;
  fingerprint: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ExtractionResult {
  owner: string;
  action: string;
  deadline: string | null;
  confidence: number;
  sourceContext: string;
}

export interface Extractor {
  extract(content: string, filename: string): Promise<ExtractionResult[]>;
}

export interface ListFilters {
  status?: 'open' | 'done' | 'dropped' | 'snoozed' | 'overdue';
  owner?: string;
  today?: string; // ISO date for computed filters (overdue, snooze expiry). Defaults to current date.
}

export interface Config {
  scan: {
    patterns: string[];
    exclude: string[];
  };
  extraction: {
    mode: 'heuristic' | 'claude-code' | 'hybrid';
  };
  owners: {
    aliases: Record<string, string[]>;
  };
  stale_threshold_days: number;
  digest: {
    default_format: 'table' | 'markdown';
  };
}

export interface SourceMetadata {
  date: string | null;
  meeting: string | null;
}
```

- [ ] **Step 9: Verify project compiles and tests run**

```bash
npx tsc --noEmit
npx vitest run
```

Expected: compilation succeeds (no test files yet, vitest exits with 0 tests).

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat: scaffold project with deps, config, types, and fixtures"
```

---

## Task 2: Config Module

**Files:**
- Create: `src/config.ts`
- Test: `tests/config.test.ts`

- [ ] **Step 1: Write failing tests for config loading**

```typescript
// tests/config.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig, DEFAULT_CONFIG } from '../src/config';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('loadConfig', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true });
  });

  it('returns default config when no file exists', () => {
    const config = loadConfig(tmpDir);
    expect(config).toEqual(DEFAULT_CONFIG);
  });

  it('loads config from .commitkeeper.yaml', () => {
    const yaml = `
extraction:
  mode: claude-code
stale_threshold_days: 14
`;
    fs.writeFileSync(path.join(tmpDir, '.commitkeeper.yaml'), yaml);
    const config = loadConfig(tmpDir);
    expect(config.extraction.mode).toBe('claude-code');
    expect(config.stale_threshold_days).toBe(14);
    // defaults preserved for unset fields
    expect(config.digest.default_format).toBe('table');
  });

  it('deep merges with defaults', () => {
    const yaml = `
owners:
  aliases:
    Andre: ["Andre Rocha", "AR"]
`;
    fs.writeFileSync(path.join(tmpDir, '.commitkeeper.yaml'), yaml);
    const config = loadConfig(tmpDir);
    expect(config.owners.aliases['Andre']).toEqual(['Andre Rocha', 'AR']);
    expect(config.scan.patterns).toEqual([]);
    expect(config.extraction.mode).toBe('heuristic');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/config.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement config.ts**

```typescript
// src/config.ts
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { Config } from './core/types';

export const DEFAULT_CONFIG: Config = {
  scan: { patterns: [], exclude: [] },
  extraction: { mode: 'heuristic' },
  owners: { aliases: {} },
  stale_threshold_days: 7,
  digest: { default_format: 'table' },
};

export function loadConfig(dir: string): Config {
  const configPath = path.join(dir, '.commitkeeper.yaml');
  if (!fs.existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = yaml.load(raw) as Partial<Config> | null;
  if (!parsed) return { ...DEFAULT_CONFIG };
  return deepMerge(DEFAULT_CONFIG, parsed) as Config;
}

export function saveConfig(dir: string, config: Config): void {
  const configPath = path.join(dir, '.commitkeeper.yaml');
  fs.writeFileSync(configPath, yaml.dump(config, { lineWidth: -1 }));
}

export function getConfigValue(config: Config, key: string): unknown {
  const parts = key.split('.');
  let current: unknown = config;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function setConfigValue(config: Config, key: string, value: string): Config {
  const parts = key.split('.');
  const result = JSON.parse(JSON.stringify(config));
  let current = result;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!(parts[i] in current)) current[parts[i]] = {};
    current = current[parts[i]];
  }
  // Try to parse as number or boolean
  let parsed: unknown = value;
  if (value === 'true') parsed = true;
  else if (value === 'false') parsed = false;
  else if (!isNaN(Number(value))) parsed = Number(value);
  current[parts[parts.length - 1]] = parsed;
  return result;
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) &&
      target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])
    ) {
      result[key] = deepMerge(target[key] as Record<string, unknown>, source[key] as Record<string, unknown>);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/config.test.ts
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/config.ts tests/config.test.ts
git commit -m "feat: add config module with YAML loading and deep merge"
```

---

## Task 3: SQLite Store

**Files:**
- Create: `src/core/store.ts`
- Test: `tests/core/store.test.ts`

- [ ] **Step 1: Write failing tests for store**

```typescript
// tests/core/store.test.ts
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
      // init already called in beforeEach
      // inserting should work without error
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
      // Item 2 (deadline 2026-03-18) is in range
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
      // Query with date after snooze expiry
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/core/store.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement store.ts**

Implement `src/core/store.ts` with:
- Constructor taking DB path (`:memory:` for tests)
- `init()` creates both `items` and `scanned_files` tables with indexes
- `nextId()` queries `MAX(CAST(SUBSTR(id, 4) AS INTEGER))` + 1, zero-padded to 3 digits
- `insert()` uses `nextId()`, throws on duplicate fingerprint (unique index)
- `update()` accepts partial fields, constructs dynamic UPDATE SET clause
- `getById()` returns ActionItem or null
- `list()` handles filters including computed `overdue` (status=open AND deadline < date)
- `getOverdue(today)`, `getDueOn(date)`, `getDueThisWeek(today)`, `getStale(thresholdDays, today)`, `getRecentlyCompleted(days, today)` — all accept explicit date parameters to avoid wall-clock dependency in tests
- `getItemsInPeriod(start, end, owner?)` — for report command, returns items created within date range
- All query methods first call `expireSnoozed(today)` which runs `UPDATE items SET status='open', snoozed_until=NULL WHERE status='snoozed' AND snoozed_until <= ?`
- `recordScan(filePath, mtimeMs)` upserts into `scanned_files`
- `shouldScan(filePath, mtimeMs)` returns true if file not in table or mtime differs

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/core/store.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/store.ts tests/core/store.test.ts
git commit -m "feat: add SQLite store with CRUD, queries, snooze expiry, and file tracking"
```

---

## Task 4: Date Resolution

**Files:**
- Create: `src/core/dates.ts`
- Test: `tests/core/dates.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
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

  it('returns original string if unrecognized', () => {
    expect(resolveDate('whenever', '2026-03-17')).toBeNull();
  });

  it('uses today as fallback anchor when source_date is null', () => {
    // Can't test exact value since "today" changes, but should not throw
    const result = resolveDate('tomorrow', null);
    expect(result).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/core/dates.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement dates.ts**

```typescript
// src/core/dates.ts

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];

export function resolveDate(raw: string | null, anchorDate: string | null): string | null {
  if (!raw) return null;

  const anchor = anchorDate ? new Date(anchorDate + 'T00:00:00') : new Date();
  const trimmed = raw.trim().toLowerCase();

  // ISO date passthrough (YYYY-MM-DD)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // "March 20" or "March 20th"
  const monthDayMatch = trimmed.match(/^(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(st|nd|rd|th)?$/);
  if (monthDayMatch) {
    const month = MONTHS.indexOf(monthDayMatch[1]);
    const day = parseInt(monthDayMatch[2]);
    const d = new Date(anchor.getFullYear(), month, day);
    return formatDate(d);
  }

  // "tomorrow"
  if (trimmed === 'tomorrow') {
    const d = new Date(anchor);
    d.setDate(d.getDate() + 1);
    return formatDate(d);
  }

  // "end of week"
  if (trimmed === 'end of week') {
    return formatDate(getNextDayOfWeek(anchor, 5)); // Friday
  }

  // "next week"
  if (trimmed === 'next week') {
    return formatDate(getNextDayOfWeek(anchor, 1, true)); // Next Monday
  }

  // "by Friday" / "before Friday"
  const dayMatch = trimmed.match(/^(?:by|before)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/);
  if (dayMatch) {
    const targetDay = DAYS.indexOf(dayMatch[1]);
    return formatDate(getNextDayOfWeek(anchor, targetDay));
  }

  return null;
}

function getNextDayOfWeek(from: Date, dayIndex: number, forceNext = false): Date {
  const d = new Date(from);
  const currentDay = d.getDay();
  let diff = dayIndex - currentDay;
  if (diff <= 0 || forceNext) diff += 7;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/core/dates.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/dates.ts tests/core/dates.test.ts
git commit -m "feat: add date resolution with relative date support"
```

---

## Task 5: Deduplicator

**Files:**
- Create: `src/core/deduplicator.ts`
- Test: `tests/core/deduplicator.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/core/deduplicator.test.ts
import { describe, it, expect } from 'vitest';
import { fingerprint, normalize, shouldInsert } from '../../src/core/deduplicator';

describe('normalize', () => {
  it('lowercases and trims', () => {
    expect(normalize('  Victor  ')).toBe('victor');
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
    const fp1 = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.5, sourceContext: 'different' }, 'test.md');
    expect(fp1).toBe(fp2); // confidence and sourceContext don't affect fingerprint
  });

  it('differs for different owners', () => {
    const fp1 = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'Andre', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    expect(fp1).not.toBe(fp2);
  });

  it('differs for different source files', () => {
    const fp1 = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'a.md');
    const fp2 = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'b.md');
    expect(fp1).not.toBe(fp2);
  });

  it('is case-insensitive', () => {
    const fp1 = fingerprint({ owner: 'Victor', action: 'Fix Bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    const fp2 = fingerprint({ owner: 'victor', action: 'fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, 'test.md');
    expect(fp1).toBe(fp2);
  });

  it('uses "manual" for null source file', () => {
    const fp = fingerprint({ owner: 'Victor', action: 'Fix bug', deadline: null, confidence: 0.9, sourceContext: '' }, null);
    expect(fp).toBeTruthy();
    expect(fp.length).toBe(16);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/core/deduplicator.test.ts
```

- [ ] **Step 3: Implement deduplicator.ts**

```typescript
// src/core/deduplicator.ts
import { createHash } from 'crypto';
import { ExtractionResult } from './types';

export function normalize(str: string): string {
  return str.toLowerCase().trim().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ');
}

export function fingerprint(item: ExtractionResult, sourceFile: string | null): string {
  const source = sourceFile ?? 'manual';
  const key = `${normalize(item.owner)}|${normalize(item.action)}|${source}`;
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

export function shouldInsert(fp: string, existingFingerprints: Set<string>): boolean {
  return !existingFingerprints.has(fp);
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/core/deduplicator.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/core/deduplicator.ts tests/core/deduplicator.test.ts
git commit -m "feat: add deduplicator with fingerprinting and normalization"
```

---

## Task 6: Heuristic Extractor

**Files:**
- Create: `src/extractors/heuristic.ts`
- Test: `tests/extractors/heuristic.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/extractors/heuristic.test.ts
import { describe, it, expect } from 'vitest';
import { HeuristicExtractor } from '../../src/extractors/heuristic';
import * as fs from 'fs';
import * as path from 'path';

describe('HeuristicExtractor', () => {
  const extractor = new HeuristicExtractor({});

  describe('pattern: Action item / TODO / AI', () => {
    it('extracts "Action item: Name to verb..."', async () => {
      const results = await extractor.extract(
        'Action item: Victor to fix 5 Urgent SLA-breaching tickets in QP Billing by March 18th.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
      expect(results[0].confidence).toBe(0.95);
    });

    it('extracts "AI: Name to verb..."', async () => {
      const results = await extractor.extract(
        'AI: Victor to update the status page before noon.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
    });

    it('extracts "TODO: verb..."', async () => {
      const results = await extractor.extract(
        'TODO: Review the new onboarding flow - Andre',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });
  });

  describe('pattern: checkbox', () => {
    it('extracts "- [ ] task - Owner"', async () => {
      const results = await extractor.extract(
        '- [ ] Schedule post-mortem for Friday - Victor',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
      expect(results[0].confidence).toBe(0.9);
    });

    it('ignores checked boxes', async () => {
      const results = await extractor.extract(
        '- [x] Already done task - Victor',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe('pattern: Name will/to verb', () => {
    it('extracts "Name will verb..."', async () => {
      const results = await extractor.extract(
        'Daniella will follow up with legal about the compliance review.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Daniella');
      expect(results[0].confidence).toBe(0.7);
    });

    it('extracts "Name to verb..."', async () => {
      const results = await extractor.extract(
        'Andre to deploy the hotfix before end of week.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });

    it('filters non-action verbs', async () => {
      const results = await extractor.extract(
        'Victor will be late to the meeting.',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe('pattern: I\'ll / I\'m going to', () => {
    it('extracts "I\'ll verb..." with speaker context', async () => {
      const results = await extractor.extract(
        "I'll handle the migration scripts tomorrow. — Daniella",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Daniella');
      expect(results[0].confidence).toBe(0.7);
    });

    it('extracts "I\'m going to verb..."', async () => {
      const results = await extractor.extract(
        "I'm going to review the PR this afternoon. — Andre",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });
  });

  describe('fixture: sample-transcript.md', () => {
    it('extracts multiple items from full transcript', async () => {
      const content = fs.readFileSync(
        path.join(__dirname, '../fixtures/sample-transcript.md'), 'utf-8'
      );
      const results = await extractor.extract(content, 'sample-transcript.md');
      expect(results.length).toBeGreaterThanOrEqual(4);
      const owners = results.map(r => r.owner);
      expect(owners).toContain('Victor');
      expect(owners).toContain('Daniella');
      expect(owners).toContain('Andre');
    });
  });

  describe('owner aliases', () => {
    it('resolves aliases to canonical name', async () => {
      const aliasExtractor = new HeuristicExtractor({
        'Andre': ['Andre Rocha', 'AR'],
      });
      const results = await aliasExtractor.extract(
        'Andre Rocha will review the PR.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/extractors/heuristic.test.ts
```

- [ ] **Step 3: Implement heuristic.ts**

Implement `src/extractors/heuristic.ts` with:
- `HeuristicExtractor` class implementing `Extractor` interface
- Constructor takes `aliases: Record<string, string[]>`
- `extract(content, filename)` splits content into lines, applies patterns:
  - `ACTION_ITEM_PATTERN`: `/^(?:action item|ai|todo):\s*(.+)/i` → confidence 0.95
  - `CHECKBOX_PATTERN`: `/^-\s*\[ \]\s*(.+)/` → confidence 0.9
  - `NAME_WILL_PATTERN`: `/^([A-Z][a-z]+)\s+will\s+(ACTION_VERB)/` → confidence 0.7
  - `NAME_TO_PATTERN`: `/^([A-Z][a-z]+)\s+to\s+(ACTION_VERB)/` → confidence 0.7
  - `ILL_PATTERN`: `/^I['']ll\s+(ACTION_VERB)/` → confidence 0.7
  - `IM_GOING_TO_PATTERN`: `/^I['']m going to\s+(ACTION_VERB)/` → confidence 0.7
- `ACTION_VERBS` list: fix, deploy, review, send, create, update, check, follow, schedule, set, write, handle, prepare, implement, test, build, configure, migrate, refactor, investigate, complete, finish, submit, address, resolve, coordinate, arrange, organize, draft, share, discuss, contact, email, call, meet, assign, delegate, prioritize, monitor, track, report, document, analyze
- Owner extraction from each matched line
- Deadline extraction via `/by\s+(.+?)(?:\.|$)/i` or `/before\s+(.+?)(?:\.|$)/i`
- Alias resolution: if extracted name matches any alias value, replace with canonical key

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/extractors/heuristic.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/extractors/heuristic.ts tests/extractors/heuristic.test.ts
git commit -m "feat: add heuristic extractor with regex patterns and verb filtering"
```

---

## Task 7: Claude Code Extractor

**Files:**
- Create: `src/extractors/claude-code.ts`
- Test: `tests/extractors/claude-code.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/extractors/claude-code.test.ts
import { describe, it, expect, vi } from 'vitest';
import { ClaudeCodeExtractor } from '../../src/extractors/claude-code';

// Mock the promisified execFile used by claude-code.ts
vi.mock('util', async (importOriginal) => {
  const actual = await importOriginal<typeof import('util')>();
  return {
    ...actual,
    promisify: (fn: Function) => {
      if (fn.name === 'execFile') {
        return mockExecFileFn;
      }
      return actual.promisify(fn as any);
    },
  };
});

let mockExecFileFn: ReturnType<typeof vi.fn>;

function mockExecFile(stdout: string, error?: Error) {
  mockExecFileFn = vi.fn().mockImplementation(async () => {
    if (error) throw error;
    return { stdout, stderr: '' };
  });
}

describe('ClaudeCodeExtractor', () => {
  const extractor = new ClaudeCodeExtractor();

  it('parses clean JSON response', async () => {
    mockExecFile('[{"owner":"Victor","action":"Fix billing bug","deadline":"2026-03-18"}]');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
    expect(results[0].owner).toBe('Victor');
    expect(results[0].confidence).toBe(0.85);
  });

  it('strips markdown fences from response', async () => {
    mockExecFile('```json\n[{"owner":"Andre","action":"Deploy hotfix","deadline":null}]\n```');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
    expect(results[0].owner).toBe('Andre');
  });

  it('strips "Here is the JSON:" preamble', async () => {
    mockExecFile('Here is the JSON:\n[{"owner":"Andre","action":"Deploy","deadline":null}]');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
  });

  it('throws descriptive error on invalid JSON', async () => {
    mockExecFile('not json at all');
    await expect(extractor.extract('text', 'test.md')).rejects.toThrow(/Failed to parse/);
  });

  it('throws descriptive error when claude CLI not found', async () => {
    const err = new Error('ENOENT') as NodeJS.ErrnoException;
    err.code = 'ENOENT';
    mockExecFile('', err);
    await expect(extractor.extract('text', 'test.md')).rejects.toThrow(/Claude Code CLI not found/);
  });

  it('rejects files over 100KB', async () => {
    const largeContent = 'x'.repeat(101 * 1024);
    await expect(extractor.extract(largeContent, 'big.md')).rejects.toThrow(/too large/);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/extractors/claude-code.test.ts
```

- [ ] **Step 3: Implement claude-code.ts**

Implement `src/extractors/claude-code.ts`:
- `ClaudeCodeExtractor` class implementing `Extractor` interface
- `extract()`:
  1. Check content.length > 100 * 1024 → throw "File too large for LLM extraction..."
  2. Build prompt string (extraction instructions)
  3. Call `execFile('claude', ['-p', prompt], { input: content })` via promisify
  4. Clean response: strip markdown fences, strip text preambles before `[`
  5. `JSON.parse()` → map to `ExtractionResult[]` with confidence 0.85
  6. Catch ENOENT → throw "Claude Code CLI not found. Install it or use --mode heuristic"
  7. Catch JSON parse errors → throw "Failed to parse Claude response. Try --mode heuristic"

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/extractors/claude-code.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/extractors/claude-code.ts tests/extractors/claude-code.test.ts
git commit -m "feat: add Claude Code extractor with async exec and error handling"
```

---

## Task 8: Extractor Orchestrator + Source Metadata

**Files:**
- Create: `src/core/extractor.ts`
- Test: `tests/core/extractor.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/core/extractor.test.ts
import { describe, it, expect } from 'vitest';
import { parseSourceMetadata } from '../../src/core/extractor';

describe('parseSourceMetadata', () => {
  it('parses standard filename', () => {
    const result = parseSourceMetadata('2026-03-17 - KE_SE War Room-transcript.md');
    expect(result.date).toBe('2026-03-17');
    expect(result.meeting).toBe('KE/SE War Room');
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
```

- [ ] **Step 2: Run tests, verify fail**

```bash
npx vitest run tests/core/extractor.test.ts
```

- [ ] **Step 3: Implement extractor.ts**

```typescript
// src/core/extractor.ts
import * as path from 'path';
import { Config, Extractor, ExtractionResult, SourceMetadata } from './types';
import { HeuristicExtractor } from '../extractors/heuristic';
import { ClaudeCodeExtractor } from '../extractors/claude-code';

export function parseSourceMetadata(filename: string): SourceMetadata {
  const base = path.basename(filename);
  const match = base.match(/^(\d{4}-\d{2}-\d{2})\s*-\s*(.+?)(-transcript)?\.md$/);
  if (!match) return { date: null, meeting: null };
  return {
    date: match[1],
    meeting: match[2].replace(/_/g, '/').trim(),
  };
}

export function createExtractor(config: Config): Extractor {
  const mode = config.extraction.mode;
  const aliases = config.owners.aliases;

  if (mode === 'heuristic') return new HeuristicExtractor(aliases);
  if (mode === 'claude-code') return new ClaudeCodeExtractor();
  // hybrid
  return {
    async extract(content: string, filename: string): Promise<ExtractionResult[]> {
      const heuristic = new HeuristicExtractor(aliases);
      const claude = new ClaudeCodeExtractor();
      const [hResults, cResults] = await Promise.all([
        heuristic.extract(content, filename),
        claude.extract(content, filename),
      ]);
      return [...hResults, ...cResults];
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/core/extractor.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/core/extractor.ts tests/core/extractor.test.ts
git commit -m "feat: add extractor orchestrator and source metadata parsing"
```

---

## Task 9: Output Formatters

**Files:**
- Create: `src/cli/output/table.ts`, `src/cli/output/markdown.ts`
- Test: `tests/cli/output.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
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
    expect(output).toContain('- **ck_001**');
    expect(output).toContain('Victor');
    expect(output).toContain('Fix billing bug');
  });

  it('returns empty message for no items', () => {
    const output = formatMarkdown([]);
    expect(output).toContain('No items');
  });
});
```

- [ ] **Step 2: Run tests, verify fail**

```bash
npx vitest run tests/cli/output.test.ts
```

- [ ] **Step 3: Implement table.ts and markdown.ts**

`src/cli/output/table.ts`:
- `formatTable(items: ActionItem[]): string` — uses chalk for colors, fixed-width columns
- Columns: ID, Owner, Action (truncated to 40 chars), Deadline, Status
- Color: red for overdue, yellow for due today, green for done, dim for dropped

`src/cli/output/markdown.ts`:
- `formatMarkdown(items: ActionItem[]): string` — pipe-friendly markdown list
- Format: `- **ck_001** | Victor | Fix billing bug | due: 2026-03-18 | open`

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/cli/output.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/output/table.ts src/cli/output/markdown.ts tests/cli/output.test.ts
git commit -m "feat: add table and markdown output formatters"
```

---

## Task 10: CLI Setup + Init Command

**Files:**
- Create: `src/cli/index.ts`, `src/cli/commands/init.ts`
- Test: `tests/cli/init.test.ts`

- [ ] **Step 1: Write failing tests for init**

```typescript
// tests/cli/init.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper init', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-init-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true });
  });

  const projectRoot = path.resolve(__dirname, '..');
  function run(args: string): string {
    return execSync(`npx tsx ${path.join(projectRoot, 'bin/commitkeeper.ts')} ${args}`, {
      cwd: tmpDir,
      encoding: 'utf-8',
      env: { ...process.env, CK_DIR: tmpDir },
    });
  }

  it('creates .commitkeeper directory', () => {
    run('init');
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper'))).toBe(true);
  });

  it('creates .commitkeeper.yaml', () => {
    run('init');
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper.yaml'))).toBe(true);
  });

  it('adds .commitkeeper/ to .gitignore', () => {
    run('init');
    const gitignore = fs.readFileSync(path.join(tmpDir, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.commitkeeper/');
  });

  it('appends to existing .gitignore without duplicating', () => {
    fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'node_modules/\n');
    run('init');
    const gitignore = fs.readFileSync(path.join(tmpDir, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('.commitkeeper/');
  });
});
```

- [ ] **Step 2: Run tests, verify fail**

```bash
npx vitest run tests/cli/init.test.ts
```

- [ ] **Step 3: Implement CLI index.ts and init command**

`src/cli/index.ts`:
- Create Commander program with name, version, description
- Global `--db <path>` option
- Register all commands (start with init only, add others in subsequent tasks)
- `program.parse(process.argv)`

`src/cli/commands/init.ts`:
- Creates `.commitkeeper/` directory
- Writes default `.commitkeeper.yaml`
- Appends `.commitkeeper/` to `.gitignore` (check if already present)
- Prints success message

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/cli/init.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/index.ts src/cli/commands/init.ts tests/cli/init.test.ts
git commit -m "feat: add CLI entry point and init command"
```

---

## Task 11: Add, Done, Drop, Snooze Commands

**Files:**
- Create: `src/cli/commands/add.ts`, `src/cli/commands/done.ts`, `src/cli/commands/drop.ts`, `src/cli/commands/snooze.ts`
- Test: `tests/cli/item-management.test.ts`

- [ ] **Step 1: Write failing tests**

Test all four commands in one file. For each command:
- Set up a temp dir with `commitkeeper init`
- Run command via `execSync`
- Verify DB state and output

Key test cases:
- `add "Fix bug" --owner Victor --due 2026-03-20` → item in DB with correct fields
- `add "Fix bug" --owner Victor` (no --due) → deadline is null
- `done ck_001` → status changes to done
- `done ck_999` → error "Item ck_999 not found"
- `drop ck_001 --reason "Not needed"` → status dropped, drop_reason set
- `snooze ck_001 --until 2026-03-25` → status snoozed, snoozed_until set
- `snooze ck_001` (no --until) → error about required flag

- [ ] **Step 2: Run tests, verify fail**

```bash
npx vitest run tests/cli/item-management.test.ts
```

- [ ] **Step 3: Implement all four commands**

Each command:
1. Opens store (from `--db` global option or `.commitkeeper/items.db` in cwd)
2. Performs operation
3. Prints confirmation

`add.ts`: `store.insert()` with fingerprint from deduplicator (source_file = null → "manual")
`done.ts`: `store.update(id, { status: 'done', updated_at: now })`
`drop.ts`: `store.update(id, { status: 'dropped', drop_reason, updated_at: now })`
`snooze.ts`: `store.update(id, { status: 'snoozed', snoozed_until, updated_at: now })`

Register all in `src/cli/index.ts`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/cli/item-management.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/add.ts src/cli/commands/done.ts src/cli/commands/drop.ts src/cli/commands/snooze.ts tests/cli/item-management.test.ts
git commit -m "feat: add item management commands (add, done, drop, snooze)"
```

---

## Task 12: List Command

**Files:**
- Create: `src/cli/commands/list.ts`
- Test: `tests/cli/list.test.ts`

- [ ] **Step 1: Write failing tests**

Test cases:
- `list` with no filters → shows all items
- `list --status open` → filters correctly
- `list --owner Victor` → filters correctly
- `list --status overdue` → shows computed overdue items
- `list --format markdown` → outputs markdown
- `list` on empty DB → "No items found"

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement list command**

Opens store, calls `store.list(filters, today)`, formats via table or markdown based on `--format`.

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/list.ts tests/cli/list.test.ts
git commit -m "feat: add list command with status/owner filtering"
```

---

## Task 13: Digest Command

**Files:**
- Create: `src/cli/commands/digest.ts`
- Test: `tests/cli/digest.test.ts`

- [ ] **Step 1: Write failing tests**

Test cases:
- Digest with mixed items → sections in correct order (overdue, due today, due this week, stale, recently completed)
- `digest --owner Victor` → only Victor's items
- `digest --format markdown` → markdown output
- Empty DB → "No items to show"

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement digest command**

Calls store query methods in order, groups results into sections, formats with section headers.

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/digest.ts tests/cli/digest.test.ts
git commit -m "feat: add digest command with sectioned daily view"
```

---

## Task 14: Scan Command

**Files:**
- Create: `src/cli/commands/scan.ts`
- Test: `tests/cli/scan.test.ts`

- [ ] **Step 1: Write failing tests**

Test cases:
- `scan "tests/fixtures/*.md"` → extracts items from fixtures, stores in DB
- `scan` with no arg → falls back to config patterns (or errors if none)
- `scan --mode heuristic` → uses heuristic extractor
- Dedup: scan same file twice → no duplicates
- File change tracking: second scan skips unchanged files
- `scan --force` → rescans even if unchanged
- Summary output: "Added 5 items, skipped 2 duplicates"
- `scan.exclude` patterns: create a config with `exclude: ["**/standup*"]`, scan a directory containing both transcript and standup fixtures, verify only transcript items are extracted
- `scan` with no arg and config `scan.patterns`: create config with patterns pointing to fixtures dir, run bare `scan`, verify items extracted
- `scan` with no arg and no config patterns: should error "Provide a glob pattern or configure..."

Interactive mode tested separately (can't easily test readline in CLI tests — test the interactive review function in isolation).

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement scan command**

1. Resolve glob (argument or config fallback)
2. Expand glob, apply exclude patterns
3. For each file: check `store.shouldScan()`, skip if unchanged (unless `--force`)
4. Read file content, call extractor
5. For each result: compute fingerprint, run dedup check, insert if new
6. Record scan in `scanned_files`
7. Print summary
8. If `--interactive`: run interactive review loop with readline (confirm/edit/discard)

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/scan.ts tests/cli/scan.test.ts
git commit -m "feat: add scan command with extraction, dedup, and file tracking"
```

---

## Task 15: Report Command

**Files:**
- Create: `src/cli/commands/report.ts`
- Test: `tests/cli/report.test.ts`

- [ ] **Step 1: Write failing tests**

Test cases:
- `report --period week` → groups by owner for current ISO week
- `report --period month` → groups by owner for current month
- `report --owner Victor` → single owner
- Report shows: total, completed, overdue, completion rate per owner
- `--format markdown` → markdown output

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement report command**

Query items created/updated within period boundaries. Group by owner. Calculate metrics.

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/report.ts tests/cli/report.test.ts
git commit -m "feat: add report command with weekly/monthly aggregation"
```

---

## Task 16: Config Get/Set Commands

**Files:**
- Create: `src/cli/commands/config.ts`
- Test: `tests/cli/config-cmd.test.ts`

- [ ] **Step 1: Write failing tests**

Test cases:
- `config set extraction.mode claude-code` → updates .commitkeeper.yaml
- `config set stale_threshold_days 14` → updates with number type
- `config get extraction.mode` → prints "heuristic"
- `config get nonexistent.key` → prints nothing or "undefined"

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement config command**

Uses `loadConfig()`, `setConfigValue()`, `getConfigValue()`, `saveConfig()` from config module.

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/config.ts tests/cli/config-cmd.test.ts
git commit -m "feat: add config get/set commands"
```

---

## Task 17: Interactive Scan Mode

**Files:**
- Create: `src/cli/interactive.ts`
- Test: `tests/cli/interactive.test.ts`

- [ ] **Step 1: Write failing tests**

Test the interactive review function in isolation (not through CLI). Mock stdin/stdout:
- Input 'c' → item confirmed (returned in results)
- Input 'd' → item discarded (not in results)
- Input 'e' → prompts for edits, returns modified item
- Items sorted by confidence descending

- [ ] **Step 2: Run tests, verify fail**

- [ ] **Step 3: Implement interactive.ts**

```typescript
// src/cli/interactive.ts
import * as readline from 'readline/promises';
import { ExtractionResult } from '../core/types';

export async function interactiveReview(
  items: ExtractionResult[],
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
): Promise<ExtractionResult[]> {
  // Sort by confidence descending
  // For each item, prompt confirm/edit/discard
  // Return confirmed/edited items
}
```

Wire into scan command when `--interactive` flag is set.

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

```bash
git add src/cli/interactive.ts tests/cli/interactive.test.ts
git commit -m "feat: add interactive scan review mode"
```

---

## Task 18: Integration Test + Polish

**Files:**
- Test: `tests/integration.test.ts`

- [ ] **Step 1: Write end-to-end integration test**

Full workflow test:
1. `init` in temp dir
2. Copy fixture files to temp dir
3. `scan` fixtures → verify items created
4. `list` → verify output
5. `done ck_001` → verify status change
6. `digest` → verify sections
7. `scan` again → verify dedup (no new items)
8. Modify fixture → `scan` again → verify new items extracted

- [ ] **Step 2: Run integration test**

```bash
npx vitest run tests/integration.test.ts
```

- [ ] **Step 3: Fix any issues found**

- [ ] **Step 4: Run full test suite**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 5: Build and verify binary works**

```bash
npm run build
./dist/bin/commitkeeper.js --help
./dist/bin/commitkeeper.js --version
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: add integration tests and verify full workflow"
```

---

## Task 19: README + Final Polish

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

Include:
- One-line description
- Install (`npm install -g commitkeeper` / `npx commitkeeper`)
- Quick start (init → scan → digest)
- All commands with examples
- Config reference
- Origin story

- [ ] **Step 2: Verify npm pack works**

```bash
npm pack --dry-run
```

Verify output includes all necessary files, excludes tests/node_modules.

- [ ] **Step 3: Final commit**

```bash
git add README.md
git commit -m "docs: add README with install, usage, and config reference"
```
