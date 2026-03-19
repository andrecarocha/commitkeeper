// src/cli/helpers.ts
import { Command } from 'commander';
import * as path from 'path';
import { Store } from '../core/store';

export function getWorkDir(): string {
  return process.env.CK_DIR || process.cwd();
}

export function openStore(program: Command): Store {
  const workDir = getWorkDir();
  const dbPath = program.opts().db || path.join(workDir, '.commitkeeper', 'items.db');
  const store = new Store(dbPath);
  store.init();
  return store;
}
