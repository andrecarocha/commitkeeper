// tests/cli/scan.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper scan', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');
  const fixturesDir = path.join(projectRoot, 'tests/fixtures');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-scan-'));
    run('init');
  }, 30000);

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true });
  });

  function run(args: string): string {
    return execSync(`npx tsx ${path.join(projectRoot, 'bin/commitkeeper.ts')} ${args}`, {
      cwd: tmpDir,
      encoding: 'utf-8',
      env: { ...process.env, CK_DIR: tmpDir },
    });
  }

  it('scans fixture files and extracts items', () => {
    // Copy fixtures to temp dir
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - Weekly Team Sync-transcript.md')
    );

    const output = run(`scan "${meetingsDir}/*.md"`);
    expect(output).toContain('Added');
    // Should have extracted at least 4 items from the transcript
    const match = output.match(/Added (\d+)/);
    expect(match).toBeTruthy();
    expect(parseInt(match![1])).toBeGreaterThanOrEqual(4);
  }, 30000);

  it('deduplicates on second scan', () => {
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - Team Sync.md')
    );

    run(`scan "${meetingsDir}/*.md"`);
    // Second scan — file unchanged, should skip
    const output2 = run(`scan "${meetingsDir}/*.md"`);
    expect(output2).toContain('skip');
  }, 45000);

  it('rescans with --force', () => {
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - Team Sync.md')
    );

    run(`scan "${meetingsDir}/*.md"`);
    // Force rescan — should process file again but dedup items
    const output = run(`scan "${meetingsDir}/*.md" --force`);
    expect(output).toContain('skipped');  // items deduped
  }, 45000);

  it('errors with no glob and no config patterns', () => {
    expect(() => run('scan')).toThrow();
  }, 15000);

  it('applies scan.exclude patterns', () => {
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - Team Sync.md')
    );
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-standup.md'),
      path.join(meetingsDir, 'template.md')
    );
    // Write config with exclude
    const configYaml = `scan:\n  exclude:\n    - "**/template.md"\nextraction:\n  mode: heuristic\n`;
    fs.writeFileSync(path.join(tmpDir, '.commitkeeper.yaml'), configYaml);

    const output = run(`scan "${meetingsDir}/*.md"`);
    // template.md should be excluded
    expect(output).not.toContain('template.md');
  }, 30000);

  it('falls back to config scan.patterns when no glob arg', () => {
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - Team Sync.md')
    );
    // Write config with patterns
    const configYaml = `scan:\n  patterns:\n    - "meetings/**/*.md"\nextraction:\n  mode: heuristic\n`;
    fs.writeFileSync(path.join(tmpDir, '.commitkeeper.yaml'), configYaml);

    const output = run('scan');
    expect(output).toContain('Added');
  }, 30000);
});
