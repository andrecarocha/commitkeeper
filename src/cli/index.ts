// src/cli/index.ts
import { Command } from 'commander';
import { registerInitCommand } from './commands/init';
// Future: import and register all other commands

const program = new Command();
program
  .name('commitkeeper')
  .description('Never lose a meeting action item again')
  .version('0.1.0');

// Global option for DB path override
program.option('--db <path>', 'Override database path');

// Register commands
registerInitCommand(program);
// Future commands will be registered here

program.parse(process.argv);
