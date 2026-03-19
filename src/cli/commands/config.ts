// src/cli/commands/config.ts
import { Command } from 'commander';
import { loadConfig, saveConfig, getConfigValue, setConfigValue } from '../../config';

export function registerConfigCommand(program: Command): void {
  const config = program
    .command('config')
    .description('Get or set configuration values');

  config
    .command('set <key> <value>')
    .description('Set a configuration value')
    .action((key: string, value: string) => {
      const workDir = process.env.CK_DIR ?? process.cwd();
      const cfg = loadConfig(workDir);
      const updated = setConfigValue(cfg, key, value);
      saveConfig(workDir, updated);
    });

  config
    .command('get <key>')
    .description('Get a configuration value')
    .action((key: string) => {
      const workDir = process.env.CK_DIR ?? process.cwd();
      const cfg = loadConfig(workDir);
      const val = getConfigValue(cfg, key);
      if (val === undefined) {
        console.log('undefined');
      } else {
        console.log(String(val));
      }
    });
}
