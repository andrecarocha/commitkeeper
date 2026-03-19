// tests/cli/report.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper report', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-report-'));
    run('init');
    // Add items with different statuses
    run('add "Task 1" --owner Victor --due 2026-03-10');
    run('add "Task 2" --owner Victor --due 2026-03-20');
    run('add "Task 3" --owner Andre --due 2026-03-15');
    run('done ck_001');
  }, 90000);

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

  it('shows report grouped by owner', () => {
    const output = run('report --period month');
    expect(output).toContain('Victor');
    expect(output).toContain('Andre');
  }, 20000);

  it('filters by --owner', () => {
    const output = run('report --period month --owner Victor');
    expect(output).toContain('Victor');
    expect(output).not.toContain('Andre');
  }, 20000);

  it('supports --format markdown', () => {
    const output = run('report --period month --format markdown');
    expect(output).toContain('#');
  }, 20000);

  it('shows completion metrics', () => {
    const output = run('report --period month');
    // Should show some kind of completion rate/count
    expect(output).toMatch(/\d/); // at least has numbers
  }, 20000);
});
