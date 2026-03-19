// src/cli/index.ts
import { Command } from 'commander';
import { registerInitCommand } from './commands/init';
import { registerAddCommand } from './commands/add';
import { registerDoneCommand } from './commands/done';
import { registerDropCommand } from './commands/drop';
import { registerSnoozeCommand } from './commands/snooze';
import { registerListCommand } from './commands/list';
import { registerDigestCommand } from './commands/digest';
import { registerScanCommand } from './commands/scan';
import { registerReportCommand } from './commands/report';
import { registerConfigCommand } from './commands/config';

const program = new Command();
program
  .name('commitkeeper')
  .description('Never lose a meeting action item again')
  .version('0.1.0');

// Global option for DB path override
program.option('--db <path>', 'Override database path');

// Register commands
registerInitCommand(program);
registerAddCommand(program);
registerDoneCommand(program);
registerDropCommand(program);
registerSnoozeCommand(program);
registerListCommand(program);
registerDigestCommand(program);
registerScanCommand(program);
registerReportCommand(program);
registerConfigCommand(program);

program.parse(process.argv);
