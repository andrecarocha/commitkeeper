import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('item management commands', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-mgmt-'));
    // Init project first
    run('init');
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

  // Test: add creates item
  it('add creates an item with correct fields', () => {
    const output = run('add "Fix billing bug" --owner Victor --due 2026-03-20');
    expect(output).toContain('ck_001');
    expect(output).toContain('Victor');
  }, 15000);

  // Test: add without --due sets null deadline
  it('add without --due creates item with no deadline', () => {
    const output = run('add "Review PR" --owner Andre');
    expect(output).toContain('ck_001');
  }, 15000);

  // Test: done marks item complete
  it('done marks item as done', () => {
    run('add "Task" --owner Victor');
    const output = run('done ck_001');
    expect(output.toLowerCase()).toContain('done');
  }, 20000);

  // Test: done with bad ID errors
  it('done with nonexistent ID shows error', () => {
    expect(() => run('done ck_999')).toThrow();
  }, 15000);

  // Test: drop marks item dropped with reason
  it('drop marks item as dropped', () => {
    run('add "Task" --owner Victor');
    const output = run('drop ck_001 --reason "Not needed"');
    expect(output.toLowerCase()).toContain('dropped');
  }, 20000);

  // Test: snooze sets snoozed status
  it('snooze sets snoozed status with date', () => {
    run('add "Task" --owner Victor');
    const output = run('snooze ck_001 --until 2026-03-25');
    expect(output.toLowerCase()).toContain('snoozed');
  }, 20000);

  // Test: snooze without --until errors
  it('snooze without --until shows error', () => {
    run('add "Task" --owner Victor');
    expect(() => run('snooze ck_001')).toThrow();
  }, 15000);
});
