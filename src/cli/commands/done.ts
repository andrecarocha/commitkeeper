// src/cli/commands/done.ts
import { Command } from 'commander';
import { openStore } from '../helpers';

export function registerDoneCommand(program: Command): void {
  program
    .command('done <id>')
    .description('Mark an action item as done')
    .action((id: string) => {
      const store = openStore(program);
      const item = store.getById(id);

      if (!item) {
        console.error(`Error: Item ${id} not found`);
        process.exit(1);
      }

      store.update(id, {
        status: 'done',
        updated_at: new Date().toISOString(),
      });

      console.log(`Marked done: ${id}`);
      console.log(`  Action: ${item.action}`);
      console.log(`  Owner: ${item.owner}`);
    });
}
