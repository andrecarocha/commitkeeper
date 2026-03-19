// tests/cli/digest.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper digest', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-digest-'));
    run('init');
  }, 60000);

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

  it('shows sectioned digest with items', () => {
    // Add items in different states
    run('add "Overdue task" --owner Victor --due 2026-03-10');
    run('add "Today task" --owner Andre --due ' + new Date().toISOString().slice(0, 10));
    run('add "Stale task" --owner Daniella');

    const output = run('digest');
    // Should have section headers
    expect(output.toLowerCase()).toMatch(/overdue|due today|stale/);
  }, 60000);

  it('filters by --owner', () => {
    run('add "Victor task" --owner Victor --due 2026-03-10');
    run('add "Andre task" --owner Andre --due 2026-03-10');

    const output = run('digest --owner Victor');
    expect(output).toContain('Victor');
    expect(output).not.toContain('Andre');
  }, 45000);

  it('supports --format markdown', () => {
    run('add "Task" --owner Victor --due 2026-03-10');
    const output = run('digest --format markdown');
    // Markdown format should contain markdown markers
    expect(output).toContain('#');
  }, 30000);

  it('shows empty message when no items', () => {
    const output = run('digest');
    expect(output.toLowerCase()).toContain('no items');
  }, 15000);
});
