// tests/cli/list.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper list', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-list-'));
    run('init');
    // Add some items
    run('add "Fix billing bug" --owner Alice --due 2026-03-15');
    run('add "Deploy hotfix" --owner Bob --due 2026-03-20');
    run('add "Follow up with legal" --owner Carol');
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

  it('lists all items with no filters', () => {
    const output = run('list');
    expect(output).toContain('Alice');
    expect(output).toContain('Bob');
    expect(output).toContain('Carol');
  }, 30000);

  it('filters by --status open', () => {
    run('done ck_001');
    const output = run('list --status open');
    expect(output).not.toContain('Fix billing');
    expect(output).toContain('Deploy hotfix');
  }, 30000);

  it('filters by --owner', () => {
    const output = run('list --owner Alice');
    expect(output).toContain('Alice');
    expect(output).not.toContain('Bob');
  }, 25000);

  it('supports --format markdown', () => {
    const output = run('list --format markdown');
    expect(output).toContain('**ck_001**');
  }, 25000);

  it('shows message for empty results', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-empty-'));
    try {
      execSync(`npx tsx ${path.join(projectRoot, 'bin/commitkeeper.ts')} init`, {
        cwd: emptyDir, encoding: 'utf-8', env: { ...process.env, CK_DIR: emptyDir },
      });
      const output = execSync(`npx tsx ${path.join(projectRoot, 'bin/commitkeeper.ts')} list`, {
        cwd: emptyDir, encoding: 'utf-8', env: { ...process.env, CK_DIR: emptyDir },
      });
      expect(output).toContain('No items');
    } finally {
      fs.rmSync(emptyDir, { recursive: true });
    }
  }, 25000);
});
