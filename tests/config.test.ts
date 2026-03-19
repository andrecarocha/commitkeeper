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
