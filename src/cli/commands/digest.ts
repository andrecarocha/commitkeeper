// src/cli/commands/digest.ts
import { Command } from 'commander';
import { openStore, getWorkDir } from '../helpers';
import { loadConfig } from '../../config';
import { formatTable } from '../output/table';
import { formatMarkdown } from '../output/markdown';
import type { ActionItem } from '../../core/types';

function filterByOwner(items: ActionItem[], owner?: string): ActionItem[] {
  if (!owner) return items;
  return items.filter((item) => item.owner.toLowerCase() === owner.toLowerCase());
}

function formatSection(title: string, items: ActionItem[], format: string): string {
  if (format === 'markdown') {
    const header = `## ${title}`;
    if (items.length === 0) return '';
    return [header, formatMarkdown(items)].join('\n');
  }
  // table format
  const header = `=== ${title} ===`;
  if (items.length === 0) return '';
  return [header, formatTable(items)].join('\n');
}

export function registerDigestCommand(program: Command): void {
  program
    .command('digest')
    .description('Show a sectioned daily digest of action items')
    .option('--owner <name>', 'Filter all sections by owner')
    .option('--format <format>', 'Output format: table or markdown')
    .action((options: { owner?: string; format?: string }) => {
      const store = openStore(program);
      const workDir = getWorkDir();
      const config = loadConfig(workDir);

      const today = new Date().toISOString().slice(0, 10);
      const format = options.format ?? config.digest.default_format ?? 'table';

      // Query all sections
      const overdueRaw = store.getOverdue(today);
      const dueTodayRaw = store.getDueOn(today);
      const dueThisWeekRaw = store.getDueThisWeek(today);
      const staleRaw = store.getStale(config.stale_threshold_days, today);
      const recentlyCompletedRaw = store.getRecentlyCompleted(3, today);

      // Exclude items already in overdue or due today from "Due This Week"
      const overdueIds = new Set(overdueRaw.map((i) => i.id));
      const dueTodayIds = new Set(dueTodayRaw.map((i) => i.id));
      const dueThisWeekFiltered = dueThisWeekRaw.filter(
        (i) => !overdueIds.has(i.id) && !dueTodayIds.has(i.id)
      );

      // Apply owner filter
      const overdue = filterByOwner(overdueRaw, options.owner);
      const dueToday = filterByOwner(dueTodayRaw, options.owner);
      const dueThisWeek = filterByOwner(dueThisWeekFiltered, options.owner);
      const stale = filterByOwner(staleRaw, options.owner);
      const recentlyCompleted = filterByOwner(recentlyCompletedRaw, options.owner);

      // Check if everything is empty
      const allEmpty =
        overdue.length === 0 &&
        dueToday.length === 0 &&
        dueThisWeek.length === 0 &&
        stale.length === 0 &&
        recentlyCompleted.length === 0;

      if (allEmpty) {
        console.log('No items to show.');
        return;
      }

      // Build output sections
      const sections = [
        formatSection('Overdue', overdue, format),
        formatSection('Due Today', dueToday, format),
        formatSection('Due This Week', dueThisWeek, format),
        formatSection('Stale', stale, format),
        formatSection('Recently Completed', recentlyCompleted, format),
      ].filter((s) => s.length > 0);

      console.log(sections.join('\n\n'));
    });
}
