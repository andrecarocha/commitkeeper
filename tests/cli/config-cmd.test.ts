// tests/cli/config-cmd.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';

describe('commitkeeper config', () => {
  let tmpDir: string;
  const projectRoot = path.resolve(__dirname, '../..');

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-config-'));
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

  it('config set updates yaml file', () => {
    run('config set extraction.mode claude-code');
    const yaml = fs.readFileSync(path.join(tmpDir, '.commitkeeper.yaml'), 'utf-8');
    expect(yaml).toContain('claude-code');
  }, 25000);

  it('config set handles numeric values', () => {
    run('config set stale_threshold_days 14');
    const yaml = fs.readFileSync(path.join(tmpDir, '.commitkeeper.yaml'), 'utf-8');
    expect(yaml).toContain('14');
  }, 25000);

  it('config get prints current value', () => {
    const output = run('config get extraction.mode');
    expect(output.trim()).toContain('heuristic');
  }, 15000);

  it('config get prints undefined for nonexistent key', () => {
    const output = run('config get nonexistent.key');
    expect(output.trim()).toMatch(/undefined|not set/i);
  }, 15000);
});
