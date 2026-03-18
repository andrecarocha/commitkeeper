# CommitKeeper — Meeting Action Item Tracker CLI

## Problem

Meeting tools capture transcripts but nobody tracks what was *promised*. Action items get lost between meetings, carry forward for days, and eventually drop. PMs and managers manually track "Owner | Item | Status | Source" matrices in daily plans — a tedious, error-prone process.

## Solution

A standalone CLI that parses meeting transcripts (markdown), extracts action items with owners and deadlines, tracks completion status across days, and surfaces overdue/stale commitments.

## Target Users

- Product managers managing multiple teams/projects
- Engineering managers running standups, 1:1s, and sprint reviews
- Team leads in async-first/distributed companies
- Anyone using markdown-based note systems (Obsidian, Logseq, Notion exports)

## Core Features

### 1. Extract Action Items from Transcripts
- Parse markdown meeting notes/transcripts
- Use heuristics + optional LLM to identify commitments (e.g., "I'll do X by Friday", "Andre to follow up with...")
- Extract: **owner**, **action**, **deadline** (if mentioned), **source** (file + meeting name + date)
- Support glob patterns for batch processing (e.g., `commitkeeper scan "meetings/2026-03-*.md"`)

### 2. Track & Persist Commitments
- Store extracted items in a local database (SQLite or YAML)
- Each item has: id, owner, action, deadline, source_file, source_date, status (open/done/dropped), created_at, updated_at
- Deduplicate across scans (same action from same meeting = one item)
- Manual add: `commitkeeper add "Deploy billing fix" --owner "Victor" --due 2026-03-20`

### 3. Daily Digest
- `commitkeeper digest` — show today's view:
  - Overdue items (past deadline, still open)
  - Due today
  - Due this week
  - Stale (no deadline, open > 7 days)
  - Recently completed
- Filterable by owner: `commitkeeper digest --owner "Daniella"`
- Output as markdown (pipe-friendly) or terminal table

### 4. Status Management
- `commitkeeper done <id>` — mark complete
- `commitkeeper drop <id>` — mark dropped (with optional reason)
- `commitkeeper snooze <id> --until 2026-03-25` — defer
- `commitkeeper list --status open --owner "Andre"` — filtered view

### 5. Reporting
- `commitkeeper report --period week` — weekly summary by owner
- Show: total items, completed, overdue, completion rate per person
- Markdown output for easy pasting into standups/EODs

## Non-Goals (v1)
- No cloud sync or multi-user collaboration
- No direct integration with task managers (Linear, Jira, ClickUp) — that's v2
- No real-time monitoring — it's a pull-based CLI
- No GUI — terminal-first

## Tech Stack

- **Language**: TypeScript (Node.js)
- **Storage**: SQLite via better-sqlite3 (single file, portable)
- **CLI framework**: Commander.js or yargs
- **Output**: chalk for terminal colors, markdown for pipe output
- **NLP extraction**: Regex heuristics first, optional OpenAI/Claude API for higher accuracy
- **Package manager**: npm (widest compatibility)
- **Distribution**: npm package (`npx commitkeeper`)

## CLI Interface

```bash
# Scan transcripts for action items
commitkeeper scan "path/to/meetings/*.md"
commitkeeper scan "path/to/file.md"

# Interactive review of extracted items (confirm/edit/discard)
commitkeeper scan "meetings/" --interactive

# Show daily digest
commitkeeper digest
commitkeeper digest --owner "Andre"
commitkeeper digest --format markdown

# List all tracked items
commitkeeper list
commitkeeper list --status open
commitkeeper list --owner "Victor" --status overdue

# Manage items
commitkeeper add "Review PR #423" --owner "Andre" --due 2026-03-20
commitkeeper done <id>
commitkeeper drop <id> --reason "No longer relevant"
commitkeeper snooze <id> --until 2026-03-25

# Reports
commitkeeper report --period week
commitkeeper report --period month --owner "Daniella"

# Config
commitkeeper init  # create .commitkeeper.yaml in current dir
commitkeeper config set llm.enabled true
commitkeeper config set llm.provider openai
```

## Data Model

```yaml
# .commitkeeper/items.db (SQLite)
items:
  - id: ck_001
    owner: "Victor"
    action: "Fix 5 Urgent SLA-breaching tickets in QP Billing"
    deadline: "2026-03-18"
    source_file: "Granola/Transcripts/2026-03-17 - KE_SE War Room-transcript.md"
    source_meeting: "KE/SE War Room"
    source_date: "2026-03-17"
    status: open  # open | done | dropped | snoozed
    snoozed_until: null
    created_at: "2026-03-17T14:00:00Z"
    updated_at: "2026-03-17T14:00:00Z"
    notes: ""
```

## Config File

```yaml
# .commitkeeper.yaml
scan:
  patterns:
    - "Granola/Transcripts/**/*.md"
    - "Granola/Meetings/**/*.md"
  exclude:
    - "**/template.md"

extraction:
  mode: heuristic  # heuristic | llm | hybrid
  llm:
    provider: openai  # openai | anthropic
    model: gpt-4o-mini  # cheap and fast for extraction

owners:
  aliases:
    "Andre": ["Andre Rocha", "andré", "AR"]
    "Daniella": ["Daniella Orika", "daniella"]
    "Victor": ["Victor", "vic"]

stale_threshold_days: 7
digest:
  default_format: table  # table | markdown
```

## Extraction Heuristics (v1)

Pattern-match for action items in transcripts:
- `"[Name] will [verb]..."` / `"[Name] to [verb]..."`
- `"Action item: ..."` / `"TODO: ..."` / `"AI: ..."`
- `"- [ ] ..."` (markdown checkboxes with context)
- `"by [date]"` / `"before [day]"` / `"deadline: ..."` for deadline extraction
- `"I'll ..."` / `"I'm going to ..."` (self-assigned, needs speaker context)

## Project Structure

```
commitkeeper/
├── src/
│   ├── cli/
│   │   ├── index.ts          # CLI entry point
│   │   ├── commands/
│   │   │   ├── scan.ts
│   │   │   ├── digest.ts
│   │   │   ├── list.ts
│   │   │   ├── add.ts
│   │   │   ├── done.ts
│   │   │   ├── drop.ts
│   │   │   ├── snooze.ts
│   │   │   ├── report.ts
│   │   │   └── config.ts
│   │   └── output/
│   │       ├── table.ts
│   │       └── markdown.ts
│   ├── core/
│   │   ├── extractor.ts       # Action item extraction engine
│   │   ├── deduplicator.ts    # Cross-scan dedup logic
│   │   ├── store.ts           # SQLite persistence
│   │   └── types.ts           # Shared types
│   ├── extractors/
│   │   ├── heuristic.ts       # Regex-based extraction
│   │   └── llm.ts             # LLM-based extraction (optional)
│   └── config.ts              # Config file loader
├── tests/
│   ├── extractor.test.ts
│   ├── deduplicator.test.ts
│   └── fixtures/
│       ├── sample-transcript.md
│       └── sample-meeting.md
├── package.json
├── tsconfig.json
├── README.md
├── LICENSE (MIT)
└── .commitkeeper.yaml.example
```

## README Positioning

> **CommitKeeper** — Never lose a meeting action item again.
>
> A CLI tool that extracts action items from meeting transcripts, tracks them across days, and alerts you when commitments go stale. Built for PMs, engineering managers, and anyone who's tired of promises falling through the cracks.

## Origin Story (for README)

Built by a Director of Product Management who was manually tracking 7-10 unfulfilled commitments across daily plans. After one too many "I thought you were going to..." moments, CommitKeeper was born.

## Future (v2+)
- Linear/Jira/GitHub Issues integration (create tickets from action items)
- Slack/Teams bot for daily digest delivery
- Calendar integration (auto-detect meeting context)
- Web dashboard (local, optional)
- `commitkeeper watch` — file watcher for auto-scan on new transcripts
