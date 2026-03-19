// src/config.ts
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { Config } from './core/types';

export const DEFAULT_CONFIG: Config = {
  scan: { patterns: [], exclude: [] },
  extraction: { mode: 'heuristic' },
  owners: { aliases: {} },
  stale_threshold_days: 7,
  digest: { default_format: 'table' },
};

export function loadConfig(dir: string): Config {
  const configPath = path.join(dir, '.commitkeeper.yaml');
  if (!fs.existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = yaml.load(raw) as Partial<Config> | null;
  if (!parsed) return { ...DEFAULT_CONFIG };
  return deepMerge(DEFAULT_CONFIG as unknown as Record<string, unknown>, parsed as unknown as Record<string, unknown>) as unknown as Config;
}

export function saveConfig(dir: string, config: Config): void {
  const configPath = path.join(dir, '.commitkeeper.yaml');
  fs.writeFileSync(configPath, yaml.dump(config, { lineWidth: -1 }));
}

export function getConfigValue(config: Config, key: string): unknown {
  const parts = key.split('.');
  let current: unknown = config;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function setConfigValue(config: Config, key: string, value: string): Config {
  const parts = key.split('.');
  const result = JSON.parse(JSON.stringify(config));
  let current = result;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!(parts[i] in current)) current[parts[i]] = {};
    current = current[parts[i]];
  }
  let parsed: unknown = value;
  if (value === 'true') parsed = true;
  else if (value === 'false') parsed = false;
  else if (!isNaN(Number(value))) parsed = Number(value);
  current[parts[parts.length - 1]] = parsed;
  return result;
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) &&
      target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])
    ) {
      result[key] = deepMerge(target[key] as Record<string, unknown>, source[key] as Record<string, unknown>);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}
