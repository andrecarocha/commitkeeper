// src/cli/commands/list.ts
import { Command } from 'commander';
import { openStore } from '../helpers';
import { formatTable } from '../output/table';
import { formatMarkdown } from '../output/markdown';
import type { ListFilters } from '../../core/types';

export function registerListCommand(program: Command): void {
  program
    .command('list')
    .description('List action items with optional filters')
    .option('--status <status>', 'Filter by status (open, done, dropped, snoozed, overdue)')
    .option('--owner <name>', 'Filter by owner name')
    .option('--format <format>', 'Output format: table or markdown', 'table')
    .action((options: { status?: string; owner?: string; format: string }) => {
      const store = openStore(program);

      const filters: ListFilters = {
        today: new Date().toISOString().slice(0, 10),
      };

      if (options.status) {
        filters.status = options.status as ListFilters['status'];
      }
      if (options.owner) {
        filters.owner = options.owner;
      }

      const items = store.list(filters);

      let output: string;
      if (options.format === 'markdown') {
        output = formatMarkdown(items);
      } else {
        output = formatTable(items);
      }

      console.log(output);
    });
}
