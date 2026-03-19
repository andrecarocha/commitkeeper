// tests/extractors/claude-code.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

// We need to mock child_process.execFile before importing the module
vi.mock('child_process', () => {
  return {
    execFile: vi.fn(),
  };
});

import { execFile } from 'child_process';
import { ClaudeCodeExtractor } from '../../src/extractors/claude-code';

function mockExecFileSuccess(stdout: string) {
  (execFile as any).mockImplementation(
    (_cmd: string, _args: string[], _opts: any, callback: Function) => {
      callback(null, stdout, '');
    }
  );
}

function mockExecFileError(error: Error) {
  (execFile as any).mockImplementation(
    (_cmd: string, _args: string[], _opts: any, callback: Function) => {
      callback(error, '', error.message);
    }
  );
}

describe('ClaudeCodeExtractor', () => {
  let extractor: ClaudeCodeExtractor;

  beforeEach(() => {
    vi.clearAllMocks();
    extractor = new ClaudeCodeExtractor();
  });

  it('parses clean JSON response', async () => {
    mockExecFileSuccess('[{"owner":"Victor","action":"Fix billing bug","deadline":"2026-03-18"}]');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
    expect(results[0].owner).toBe('Victor');
    expect(results[0].confidence).toBe(0.85);
  });

  it('strips markdown fences from response', async () => {
    mockExecFileSuccess('```json\n[{"owner":"Andre","action":"Deploy hotfix","deadline":null}]\n```');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
    expect(results[0].owner).toBe('Andre');
  });

  it('strips "Here is the JSON:" preamble', async () => {
    mockExecFileSuccess('Here is the JSON:\n[{"owner":"Andre","action":"Deploy","deadline":null}]');
    const results = await extractor.extract('transcript text', 'test.md');
    expect(results).toHaveLength(1);
  });

  it('throws descriptive error on invalid JSON', async () => {
    mockExecFileSuccess('not json at all');
    await expect(extractor.extract('text', 'test.md')).rejects.toThrow(/Failed to parse/);
  });

  it('throws descriptive error when claude CLI not found', async () => {
    const err = new Error('ENOENT') as NodeJS.ErrnoException;
    err.code = 'ENOENT';
    mockExecFileError(err);
    await expect(extractor.extract('text', 'test.md')).rejects.toThrow(/Claude Code CLI not found/);
  });

  it('rejects files over 100KB', async () => {
    const largeContent = 'x'.repeat(101 * 1024);
    await expect(extractor.extract(largeContent, 'big.md')).rejects.toThrow(/too large/);
  });
});
