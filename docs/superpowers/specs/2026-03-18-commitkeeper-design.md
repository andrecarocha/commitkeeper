# CommitKeeper — Design Spec

## Overview

A CLI tool that extracts action items from meeting transcripts (markdown), tracks them in SQLite, and surfaces overdue/stale commitments. Built for PMs and engineering managers who lose action items between meetings.

**Distribution**: npm package (`npx commitkeeper`)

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
| `[Name] will [verb]...` | "Victor will fix the billing bug" | 0.9 |
| `[Name] to [verb]...` | "Daniella to follow up with legal" | 0.85 |
| `Action item:` / `TODO:` / `AI:` | "AI: Andre to review PR" | 0.95 |
| `- [ ] ...` (checkbox) | "- [ ] Deploy hotfix by Friday" | 0.9 |
| `by [date]` / `before [day]` | deadline extraction, attached to nearest action | — |
| `I'll ...` / `I'm going to ...` | "I'll handle the migration" | 0.7 |

Owner resolution: matched names run through alias map from config.

### Claude Code Extractor

Shells out to `claude -p` non-interactively. No API key needed — uses the user's Claude Code subscription.

```typescript
async function extract(content: string, filename: string): Promise<ExtractionResult[]> {
  const prompt = `Extract action items from this meeting transcript.
Return ONLY a JSON array: [{"owner": "...", "action": "...", "deadline": "..." or null}]
No markdown, no explanation.

${content}`;

  const result = execFileSync('claude', ['-p'], {
    input: prompt,
    encoding: 'utf-8',
  });

  // Strip markdown fences if present
  const cleaned = result.replace(/^```json?\n?/m, '').replace(/\n?```$/m, '');
  return JSON.parse(cleaned).map(item => ({
    ...item,
    confidence: 0.85,
    sourceContext: '',
  }));
}
```

Security: transcript passed via stdin (not shell-interpolated) to prevent command injection and avoid argument length limits.

Falls back gracefully if `claude` CLI isn't installed (error message suggesting `--mode heuristic`).

### Orchestrator

`extractor.ts` reads `extraction.mode` from config:
- `heuristic` — regex only
- `claude-code` — Claude Code only
- `hybrid` — runs both, merges via deduplicator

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
| `scan <glob>` | extractor, deduplicator, store | `--interactive`, `--mode heuristic\|claude-code\|hybrid` |
| `digest` | store queries | `--owner`, `--format table\|markdown` |
| `list` | store.list() | `--status open\|done\|dropped\|snoozed\|overdue`, `--owner` |
| `add <action>` | store.insert() | `--owner` (required), `--due` |
| `done <id>` | store.update() | — |
| `drop <id>` | store.update() | `--reason` |
| `snooze <id>` | store.update() | `--until` (required) |
| `report` | store queries + aggregation | `--period week\|month`, `--owner` |
| `init` | config | Creates `.commitkeeper/` + `.commitkeeper.yaml` |
| `config set <key> <val>` | config | Dot-notation keys |

**Global option**: `--db <path>` to override default DB location.

**Note**: `list --status overdue` is a computed filter (status=open AND deadline < today), not a stored status value.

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
extraction:
  mode: heuristic       # heuristic | claude-code | hybrid
owners:
  aliases: {}
stale_threshold_days: 7
digest:
  default_format: table # table | markdown
```

`commitkeeper init` creates both `.commitkeeper/` directory and `.commitkeeper.yaml`.

Falls back to sensible defaults if no config file exists.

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
