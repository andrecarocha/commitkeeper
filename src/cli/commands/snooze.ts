// src/cli/commands/snooze.ts
import { Command } from 'commander';
import { openStore } from '../helpers';

export function registerSnoozeCommand(program: Command): void {
  program
    .command('snooze <id>')
    .description('Snooze an action item until a future date')
    .option('--until <date>', 'Date to snooze until (YYYY-MM-DD)')
    .action((id: string, options: { until?: string }) => {
      if (!options.until) {
        console.error('Error: --until <date> is required');
        process.exit(1);
      }

      const store = openStore(program);
      const item = store.getById(id);

      if (!item) {
        console.error(`Error: Item ${id} not found`);
        process.exit(1);
      }

      store.update(id, {
        status: 'snoozed',
        snoozed_until: options.until,
        updated_at: new Date().toISOString(),
      });

      console.log(`Snoozed: ${id}`);
      console.log(`  Action: ${item.action}`);
      console.log(`  Until: ${options.until}`);
    });
}
