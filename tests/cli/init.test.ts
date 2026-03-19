// tests/cli/init.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper init', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-init-'));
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

  it('creates .commitkeeper directory', () => {
    run('init');
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper'))).toBe(true);
  }, 10000);

  it('creates .commitkeeper.yaml', () => {
    run('init');
    expect(fs.existsSync(path.join(tmpDir, '.commitkeeper.yaml'))).toBe(true);
  }, 10000);

  it('adds .commitkeeper/ to .gitignore', () => {
    run('init');
    const gitignore = fs.readFileSync(path.join(tmpDir, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.commitkeeper/');
  }, 10000);

  it('appends to existing .gitignore without duplicating', () => {
    fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'node_modules/\n');
    run('init');
    const gitignore = fs.readFileSync(path.join(tmpDir, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('.commitkeeper/');
    // Should not duplicate if run again
    run('init');
    const gitignore2 = fs.readFileSync(path.join(tmpDir, '.gitignore'), 'utf-8');
    const count = (gitignore2.match(/\.commitkeeper\//g) || []).length;
    expect(count).toBe(1);
  }, 20000);
});
