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
