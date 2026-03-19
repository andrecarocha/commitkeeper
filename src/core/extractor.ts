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
