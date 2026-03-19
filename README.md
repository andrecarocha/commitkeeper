# CommitKeeper

**CommitKeeper — Never lose a meeting action item again.**

A CLI tool that extracts action items from meeting transcripts, tracks them in SQLite, and alerts you when commitments go stale.

---

## What it does

CommitKeeper parses markdown meeting notes and transcripts, extracts commitments (with owners and deadlines), and keeps them in a local SQLite database. Run `digest` each morning to see what is overdue, due today, or silently going stale. Everything stays on your machine — no cloud, no accounts.

---

## Install

```bash
npm install -g commitkeeper
```

Or run without installing:

```bash
npx commitkeeper
```

Requires Node.js >= 18.

---

## Quick start

```bash
# 1. Initialize config in your project or notes directory
commitkeeper init

# 2. Scan your meeting transcripts
commitkeeper scan "meetings/2026-03-*.md"

# 3. See today's digest
commitkeeper digest
```

---

## Commands

### `init`

Create a `.commitkeeper.yaml` config file in the current directory.

```bash
commitkeeper init
```

---

### `scan`

Parse one or more transcript files and extract action items.

```bash
# Scan a single file
commitkeeper scan "meetings/2026-03-17-standup.md"

# Scan with a glob pattern
commitkeeper scan "meetings/**/*.md"

# Use patterns from .commitkeeper.yaml (no argument needed)
commitkeeper scan

# Review each extracted item before saving
commitkeeper scan "meetings/*.md" --interactive

# Override the extraction mode
commitkeeper scan "meetings/*.md" --mode heuristic
commitkeeper scan "meetings/*.md" --mode claude-code
commitkeeper scan "meetings/*.md" --mode hybrid

# Force rescan even if files have not changed since last scan
commitkeeper scan "meetings/*.md" --force
```

---

### `digest`

Show a sectioned daily view of your action items.

Sections: **Overdue**, **Due Today**, **Due This Week**, **Stale**, **Recently Completed**.

```bash
commitkeeper digest

# Filter to a specific owner
commitkeeper digest --owner "Alice"

# Output as markdown (pipe-friendly)
commitkeeper digest --format markdown
```

---

### `list`

List tracked items with optional filters.

```bash
commitkeeper list

# Filter by status: open, done, dropped, snoozed, overdue
commitkeeper list --status open
commitkeeper list --status overdue

# Filter by owner
commitkeeper list --owner "Alice"

# Combine filters
commitkeeper list --status open --owner "Bob"

# Markdown output
commitkeeper list --format markdown
```

---

### `add`

Manually add an action item.

```bash
commitkeeper add "Review PR #423"
commitkeeper add "Deploy billing fix" --owner "Alice" --due 2026-03-20
```

---

### `done`

Mark an item as complete.

```bash
commitkeeper done ck_001
```

---

### `drop`

Mark an item as dropped (no longer relevant).

```bash
commitkeeper drop ck_002
commitkeeper drop ck_002 --reason "Superseded by new approach"
```

---

### `snooze`

Defer an item until a future date.

```bash
commitkeeper snooze ck_003 --until 2026-03-25
```

---

### `report`

Show a summary table of action items by owner for a time period.

```bash
# This week (default)
commitkeeper report

# This month
commitkeeper report --period month

# Filter to a specific owner
commitkeeper report --period week --owner "Alice"

# Markdown output
commitkeeper report --period month --format markdown
```

---

### `config`

Read and write configuration values.

```bash
commitkeeper config get extraction.mode
commitkeeper config set extraction.mode hybrid
commitkeeper config set llm.provider anthropic
```

---

## Config reference

Run `commitkeeper init` to create `.commitkeeper.yaml`. The full structure with all options:

```yaml
# .commitkeeper.yaml

scan:
  # Glob patterns to scan (used when no argument is passed to `scan`)
  patterns:
    - "meetings/**/*.md"
    - "notes/transcripts/**/*.md"
  # Patterns to exclude
  exclude:
    - "**/template.md"

extraction:
  # Extraction mode: heuristic | claude-code | hybrid
  mode: heuristic
  llm:
    # LLM provider (for claude-code and hybrid modes)
    provider: anthropic   # anthropic | openai
    model: claude-3-haiku-20240307

owners:
  # Normalize name variants to a canonical owner name
  aliases:
    "Alice": ["Alice Smith", "alice", "AS"]
    "Bob": ["Bob Jones", "bob"]

# Number of days before an item with no deadline is considered stale
stale_threshold_days: 7

digest:
  default_format: table   # table | markdown
```

---

## Extraction modes

| Mode | Description |
|------|-------------|
| `heuristic` | Regex-based. Fast, offline, no API key needed. Catches common patterns: "Alice to do X", "Action item: ...", "- [ ] ...", "I'll ...", deadlines like "by Friday". |
| `claude-code` | Uses the Claude CLI (`claude`) to extract action items with full language understanding. More accurate on complex or informal transcripts. Requires Claude to be installed and authenticated. |
| `hybrid` | Runs heuristic extraction first, then passes the transcript to Claude for a second pass. Merges and deduplicates results. Best recall. |

---

## Origin story

Built by a Director of Product Management who was manually tracking 7-10 unfulfilled commitments across daily plans. After one too many "I thought you were going to..." moments, CommitKeeper was born.

---

## License

ISC
