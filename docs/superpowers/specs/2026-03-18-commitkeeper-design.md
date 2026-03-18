# CommitKeeper — Design Spec

## Overview

A CLI tool that extracts action items from meeting transcripts (markdown), tracks them in SQLite, and surfaces overdue/stale commitments. Built for PMs and engineering managers who lose action items between meetings.

**Distribution**: npm package (`npx commitkeeper`)
**Minimum Node.js**: 18 LTS (required for `readline/promises`, N-API for better-sqlite3)
**Module system**: CommonJS (`"type": "commonjs"` in package.json) — better-sqlite3 is CJS, avoids ESM shim complexity

## Architecture

Monolith-first. Single package with well-separated modules. No monorepo, no plugin system.

```
commitkeeper-claude/
├── bin/
│   └── commitkeeper.ts           # Shebang entrypoint
├── src/
│   ├── cli/
│   │   ├── index.ts              # Commander.js program setup
│   │   ├── commands/
│   │   │   ├── scan.ts           # --interactive, --mode
│   │   │   ├── digest.ts         # --owner, --format
│   │   │   ├── list.ts           # --status, --owner
│   │   │   ├── add.ts            # --owner, --due
│   │   │   ├── done.ts
│   │   │   ├── drop.ts           # --reason
│   │   │   ├── snooze.ts         # --until
│   │   │   ├── report.ts         # --period, --owner
│   │   │   └── config.ts         # init, config set/get
│   │   └── output/
│   │       ├── table.ts          # chalk terminal tables
│   │       └── markdown.ts       # markdown formatter
│   ├── core/
│   │   ├── types.ts              # ActionItem, Config, ExtractionResult
│   │   ├── store.ts              # SQLite CRUD via better-sqlite3
│   │   ├── extractor.ts          # Orchestrator: picks extractor by mode
│   │   ├── deduplicator.ts       # Fingerprinting + dedup
│   │   └── dates.ts              # Relative → absolute date resolution
│   ├── extractors/
│   │   ├── heuristic.ts          # Regex-based extraction
│   │   └── claude-code.ts        # Shells out to `claude -p`
│   └── config.ts                 # Load/save .commitkeeper.yaml
├── tests/
│   ├── core/
│   │   ├── store.test.ts
│   │   ├── extractor.test.ts
│   │   ├── deduplicator.test.ts
│   │   └── dates.test.ts
│   ├── extractors/
│   │   ├── heuristic.test.ts
│   │   └── claude-code.test.ts
│   ├── cli/
│   │   ├── scan.test.ts
│   │   ├── digest.test.ts
│   │   ├── list.test.ts
│   │   └── ...
│   └── fixtures/
│       ├── sample-transcript.md
│       └── sample-meeting.md
├── package.json
├── tsconfig.json
├── vitest.config.ts
└── .commitkeeper.yaml.example
```

## Data Model

### SQLite Schema

Single file at `.commitkeeper/items.db`, created by `commitkeeper init`.

```sql
CREATE TABLE items (
  id TEXT PRIMARY KEY,              -- "ck_001", sequential
  owner TEXT NOT NULL,
  action TEXT NOT NULL,
  deadline TEXT,                     -- ISO date or NULL
  source_file TEXT,
  source_meeting TEXT,
  source_date TEXT,                  -- ISO date
  status TEXT NOT NULL DEFAULT 'open',  -- open | done | dropped | snoozed
  snoozed_until TEXT,               -- ISO date or NULL
  drop_reason TEXT,
  fingerprint TEXT,                  -- dedup hash
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,         -- ISO datetime
  updated_at TEXT NOT NULL          -- ISO datetime
);

CREATE INDEX idx_items_status ON items(status);
CREATE INDEX idx_items_owner ON items(owner);
CREATE INDEX idx_items_deadline ON items(deadline);
CREATE UNIQUE INDEX idx_items_fingerprint ON items(fingerprint);
```

### Store API

```typescript
interface Store {
  init(): void;
  insert(item: Omit<ActionItem, 'id'>): ActionItem;
  update(id: string, fields: Partial<ActionItem>): ActionItem;
  getById(id: string): ActionItem | null;
  list(filters: ListFilters): ActionItem[];
  getOverdue(date: string): ActionItem[];
  getDueOn(date: string): ActionItem[];
  getDueThisWeek(date: string): ActionItem[];
  getStale(thresholdDays: number): ActionItem[];
  getRecentlyCompleted(days: number): ActionItem[];
  nextId(): string;
}
```

ID generation: sequential `ck_XXX` — query max existing ID, increment.

Constructor takes an explicit DB path so tests can use temp directories or `:memory:`.

## Extraction Engine

### Common Interface

```typescript
interface ExtractionResult {
  owner: string;
  action: string;
  deadline: string | null;
  confidence: number;             // 0-1, for interactive sort order
  sourceContext: string;           // original matched line/paragraph
}

interface Extractor {
  extract(content: string, filename: string): Promise<ExtractionResult[]>;
}
```

### Heuristic Extractor

Regex patterns applied in order:

| Pattern | Example | Confidence |
|---------|---------|------------|
| `[Name] will [verb]...` | "Victor will fix the billing bug" | 0.7 |
| `[Name] to [verb]...` | "Daniella to follow up with legal" | 0.7 |
| `Action item:` / `TODO:` / `AI:` | "AI: Andre to review PR" | 0.95 |
| `- [ ] ...` (checkbox) | "- [ ] Deploy hotfix by Friday" | 0.9 |
| `by [date]` / `before [day]` | deadline extraction, attached to nearest action | — |
| `I'll ...` / `I'm going to ...` | "I'll handle the migration" | 0.7 |

Owner resolution: matched names run through alias map from config.

**False positive mitigation**: `[Name] will/to [verb]` patterns filter for action verbs only (fix, deploy, review, send, create, update, check, follow up, schedule, set up, etc.). Non-action matches like "Victor will be late" or "Send to Victor to review" are excluded. The lower confidence (0.7) also means these surface last in interactive mode.

### Claude Code Extractor

Shells out to `claude -p` non-interactively. No API key needed — uses the user's Claude Code subscription.

```typescript
import { execFile } from 'child_process';
import { promisify } from 'util';
const execFileAsync = promisify(execFile);

async function extract(content: string, filename: string): Promise<ExtractionResult[]> {
  const prompt = `Extract action items from this meeting transcript.
Return ONLY a JSON array: [{"owner": "...", "action": "...", "deadline": "..." or null}]
No markdown, no explanation.`;

  const { stdout } = await execFileAsync('claude', ['-p', prompt], {
    input: content,          // transcript passed via stdin
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024,
  });

  // Strip markdown fences if present
  const cleaned = stdout.replace(/^```json?\n?/m, '').replace(/\n?```$/m, '');
  return JSON.parse(cleaned).map(item => ({
    ...item,
    confidence: 0.85,
    sourceContext: '',
  }));
}
```

**Key details:**
- Uses async `execFile` (not `execFileSync`) to avoid blocking the event loop during multi-file scans
- Prompt passed as CLI argument, transcript content passed via stdin — keeps prompt separate from untrusted content
- **File size limit**: Files >100KB are skipped with a warning ("File too large for LLM extraction. Use `--mode heuristic` or split the file."). This avoids hitting Claude Code's context window limits.

Falls back gracefully if `claude` CLI isn't installed (error message suggesting `--mode heuristic`).

### Source Metadata Extraction

`source_meeting` and `source_date` are parsed from the filename using a common pattern: `YYYY-MM-DD - Meeting Name[-transcript].md`.

```typescript
// "2026-03-17 - KE_SE War Room-transcript.md"
// → source_date: "2026-03-17", source_meeting: "KE/SE War Room"
function parseSourceMetadata(filename: string): { date: string | null; meeting: string | null } {
  const match = filename.match(/^(\d{4}-\d{2}-\d{2})\s*-\s*(.+?)(-transcript)?\.md$/);
  if (!match) return { date: null, meeting: null };
  return {
    date: match[1],
    meeting: match[2].replace(/_/g, '/').trim(),
  };
}
```

Fallbacks:
- If filename doesn't match the pattern: `source_date` = file modification date, `source_meeting` = filename without extension
- `source_date` is critical because `dates.ts` uses it as anchor for relative deadline resolution. If null, falls back to today.

### Orchestrator

`extractor.ts` reads `extraction.mode` from config:
- `heuristic` — regex only
- `claude-code` — Claude Code only
- `hybrid` — runs both, merges via deduplicator. Since heuristic and Claude Code may phrase the same action differently, near-duplicates are possible. In hybrid mode, use `--interactive` to review and clean up. Without `--interactive`, both sets are saved and the user can manage duplicates manually via `drop`.

### Date Resolution

`dates.ts` resolves relative dates to absolute ISO strings using the **source_date as anchor** (not today), since transcripts may be scanned days later.

Supported patterns:
- "by Friday" → next Friday from source_date
- "end of week" → Friday of source_date's week
- "tomorrow" → source_date + 1
- "March 20" / "2026-03-20" → absolute
- "next week" → Monday of following week

## Deduplication

### Fingerprinting

```typescript
function fingerprint(item: ExtractionResult, sourceFile: string): string {
  const key = `${normalize(item.owner)}|${normalize(item.action)}|${sourceFile}`;
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}
```

`normalize()`: lowercase, trim, collapse whitespace, strip punctuation.

### Rules

- Same owner + same action + same source file = duplicate → skip
- Same owner + same action + different source file = new item (restated in another meeting)
- Re-scanning an edited file does NOT auto-update existing items — manual status management only

Fingerprint stored on the item with a unique index. On insert, existing fingerprint → skip silently.

**Manually-added items** (`commitkeeper add`): use `"manual"` as the source_file component in the fingerprint. This means two manual adds with the same owner+action are deduped, but a manual add and a scanned item with the same text are treated as separate entries.

## Interactive Scan

When `commitkeeper scan "files/*.md" --interactive`:

```
Found 4 action items in "2026-03-17 - War Room.md"

[1/4] Victor → "Fix 5 Urgent SLA-breaching tickets" (due: 2026-03-18)
      confidence: 0.9 | source: line 42
      (c)onfirm  (e)dit  (d)iscard  ? _
```

Three actions:
- **confirm** — save to DB as-is
- **edit** — prompt for field-by-field edits (owner, action, deadline), then save
- **discard** — don't save, move to next

Uses Node's built-in `readline`. Items sorted by confidence descending.

Without `--interactive`, all items are auto-confirmed with a summary printed at the end (items added + items deduped).

## CLI Commands

| Command | Core dependency | Flags |
|---------|----------------|-------|
| `scan [glob]` | extractor, deduplicator, store | `--interactive`, `--mode heuristic\|claude-code\|hybrid`, `--force` (glob optional — falls back to config `scan.patterns`) |
| `digest` | store queries | `--owner`, `--format table\|markdown` |
| `list` | store.list() | `--status open\|done\|dropped\|snoozed\|overdue`, `--owner`, `--format table\|markdown` |
| `add <action>` | store.insert() | `--owner` (required), `--due` |
| `done <id>` | store.update() | — |
| `drop <id>` | store.update() | `--reason` |
| `snooze <id>` | store.update() | `--until` (required). Sets status=snoozed, snoozed_until=date |
| `report` | store queries + aggregation | `--period week\|month`, `--owner`, `--format table\|markdown` |
| `init` | config | Creates `.commitkeeper/` + `.commitkeeper.yaml` |
| `config set <key> <val>` | config | Dot-notation keys |
| `config get <key>` | config | Print current value for key |

**Global option**: `--db <path>` to override default DB location.

**Note**: `list --status overdue` is a computed filter (status=open AND deadline < today), not a stored status value.

### Snooze Behavior

Snoozed items automatically transition back to `open` when `snoozed_until <= today`. This is computed on read — `digest`, `list`, and `report` treat expired-snooze items as open. The DB is updated lazily: when any query encounters an expired snooze, it updates the row (status→open, snoozed_until→null).

### Report Period Boundaries

- `--period week`: current ISO week (Monday 00:00 through Sunday 23:59)
- `--period month`: current calendar month (1st through last day)

### Digest Sections (in order)

1. Overdue (past deadline, status=open)
2. Due today
3. Due this week
4. Stale (no deadline, open > `stale_threshold_days`)
5. Recently completed (done in last 3 days)

### Report Aggregation

Groups by owner for the given period. Per owner: total items, completed, overdue, completion rate.

## Config

File: `.commitkeeper.yaml` in cwd. Loaded via `js-yaml`. Looked up in cwd only (no walk-up).

```yaml
scan:
  patterns:                        # default globs when `scan` is run with no argument
    - "Granola/Transcripts/**/*.md"
    - "Granola/Meetings/**/*.md"
  exclude:
    - "**/template.md"
extraction:
  mode: heuristic       # heuristic | claude-code | hybrid
  # Note: SPEC's extraction.llm.provider/model keys are dropped.
  # The LLM path uses `claude -p` directly — no API key or model selection needed.
owners:
  aliases: {}
stale_threshold_days: 7
digest:
  default_format: table # table | markdown
```

`commitkeeper init` creates both `.commitkeeper/` directory and `.commitkeeper.yaml`. It also appends `.commitkeeper/` to `.gitignore` (creating the file if needed) to prevent accidental commits of the SQLite database.

Falls back to sensible defaults if no config file exists.

### Scan Behavior

- If `scan` is invoked with a glob argument, use that argument.
- If invoked with no argument, fall back to `scan.patterns` from config.
- If no config and no argument → error: "Provide a glob pattern or configure `scan.patterns` in .commitkeeper.yaml"
- `scan.exclude` patterns are always applied as negative filters.

### File Change Tracking

The scanner stores `mtime` (file modification time) for each scanned file in a `scanned_files` table:

```sql
CREATE TABLE scanned_files (
  file_path TEXT PRIMARY KEY,
  mtime_ms INTEGER NOT NULL,      -- file mtime in milliseconds
  last_scanned TEXT NOT NULL      -- ISO datetime
);
```

On re-scan, files whose `mtime` hasn't changed since `last_scanned` are skipped. This avoids redundant extraction (especially expensive for LLM mode). Use `scan --force` to bypass and re-scan all files.

## Error Handling

- DB doesn't exist → "Run `commitkeeper init` first"
- `claude` CLI not found → "Install Claude Code or use `--mode heuristic`"
- Invalid item ID → "Item ck_XXX not found"
- No files match glob → "No files matched pattern: ..."
- JSON parse failure from Claude Code → "Failed to parse Claude response. Try `--mode heuristic`"

## Dependencies

**Runtime:**
- `commander` — CLI framework
- `better-sqlite3` — SQLite
- `chalk` — terminal colors
- `js-yaml` — config parsing
- `glob` — file pattern matching

**Dev:**
- `vitest` — test runner
- `typescript` — compiler
- `@types/better-sqlite3` — type definitions
- `@types/js-yaml` — type definitions

## Testing Strategy

Full TDD. Tests written before implementation.

| Layer | What's tested | Approach |
|-------|--------------|----------|
| `extractors/heuristic.ts` | Pattern matching accuracy | Fixture transcripts → expected items |
| `extractors/claude-code.ts` | Prompt construction, response parsing, error handling | Mock `execFileSync`, test JSON/fence stripping |
| `core/store.ts` | All CRUD, queries, ID generation | In-memory SQLite (`:memory:`) |
| `core/deduplicator.ts` | Fingerprinting, dedup logic | Unit tests with crafted inputs |
| `core/dates.ts` | Relative → absolute date resolution | Pure function tests with fixed anchor dates |
| `cli/commands/*.ts` | End-to-end per command | Temp DB, invoke programmatically, assert output + DB state |
| `cli/output/*.ts` | Formatting | Snapshot tests for table and markdown output |

**Fixtures**: 2-3 realistic transcript files (war room, standup, 1:1) serving as both test data and documentation.

## Non-Goals (v1)

- No cloud sync or multi-user collaboration
- No task manager integrations (Linear, Jira, ClickUp)
- No real-time monitoring / file watching
- No GUI
- No fuzzy dedup matching
