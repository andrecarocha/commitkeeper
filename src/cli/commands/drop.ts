// src/cli/commands/drop.ts
import { Command } from 'commander';
import { openStore } from '../helpers';

export function registerDropCommand(program: Command): void {
  program
    .command('drop <id>')
    .description('Drop an action item')
    .option('--reason <text>', 'Reason for dropping')
    .action((id: string, options: { reason?: string }) => {
      const store = openStore(program);
      const item = store.getById(id);

      if (!item) {
        console.error(`Error: Item ${id} not found`);
        process.exit(1);
      }

      store.update(id, {
        status: 'dropped',
        drop_reason: options.reason ?? null,
        updated_at: new Date().toISOString(),
      });

      console.log(`Dropped: ${id}`);
      console.log(`  Action: ${item.action}`);
      if (options.reason) {
        console.log(`  Reason: ${options.reason}`);
      }
    });
}
