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
  today?: string;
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
