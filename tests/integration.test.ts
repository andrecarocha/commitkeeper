import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('CommitKeeper integration', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '..');
  const fixturesDir = path.join(projectRoot, 'tests/fixtures');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-integration-'));
  });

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

  it('full workflow: init → scan → list → done → digest → rescan', () => {
    // 1. Init
    const initOutput = run('init');
    expect(initOutput.toLowerCase()).toContain('initialized');
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper.yaml'))).toBe(true);

    // 2. Copy fixtures
    const meetingsDir = path.join(tmpDir, 'meetings');
    fs.mkdirSync(meetingsDir);
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-transcript.md'),
      path.join(meetingsDir, '2026-03-17 - KE_SE War Room-transcript.md')
    );

    // 3. Scan
    const scanOutput = run(`scan "${meetingsDir}/*.md"`);
    expect(scanOutput).toContain('Added');
    const addedMatch = scanOutput.match(/Added (\d+)/);
    expect(addedMatch).toBeTruthy();
    const addedCount = parseInt(addedMatch![1]);
    expect(addedCount).toBeGreaterThanOrEqual(4);

    // 4. List
    const listOutput = run('list');
    expect(listOutput).toContain('Victor');
    expect(listOutput).toContain('Andre');

    // 5. Done first item
    const doneOutput = run('done ck_001');
    expect(doneOutput.toLowerCase()).toContain('done');

    // 6. List with status filter
    const openOutput = run('list --status open');
    expect(openOutput).not.toContain('ck_001');

    // 7. Digest
    const digestOutput = run('digest');
    expect(digestOutput.length).toBeGreaterThan(0);

    // 8. Rescan — should skip unchanged file
    const rescanOutput = run(`scan "${meetingsDir}/*.md"`);
    expect(rescanOutput.toLowerCase()).toContain('skip');

    // 9. Add new file and scan again
    fs.copyFileSync(
      path.join(fixturesDir, 'sample-standup.md'),
      path.join(meetingsDir, '2026-03-18 - Engineering Standup.md')
    );
    const scan2Output = run(`scan "${meetingsDir}/*.md"`);
    expect(scan2Output).toContain('Added');

    // 10. Report
    const reportOutput = run('report --period month');
    expect(reportOutput.length).toBeGreaterThan(0);
  }, 120000);
});
