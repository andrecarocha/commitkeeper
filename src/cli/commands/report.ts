// src/cli/commands/report.ts
import { Command } from 'commander';
import { openStore } from '../helpers';
import type { ActionItem } from '../../core/types';

interface OwnerStats {
  owner: string;
  total: number;
  done: number;
  overdue: number;
  rate: string;
}

function getPeriodBounds(period: string): { start: string; end: string; label: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed

  if (period === 'month') {
    const start = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
    const label = now.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { start, end, label };
  }

  // Default: week (ISO week: Monday through Sunday)
  const dow = now.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const isoDay = dow === 0 ? 7 : dow;
  const msPerDay = 86400000;
  const mondayMs = now.getTime() - (isoDay - 1) * msPerDay;
  const sundayMs = mondayMs + 6 * msPerDay;
  const start = new Date(mondayMs).toISOString().slice(0, 10);
  const end = new Date(sundayMs).toISOString().slice(0, 10);
  const label = `Week of ${start}`;
  return { start, end, label };
}

function computeStats(items: ActionItem[], today: string): OwnerStats[] {
  const byOwner = new Map<string, ActionItem[]>();
  for (const item of items) {
    const existing = byOwner.get(item.owner) ?? [];
    existing.push(item);
    byOwner.set(item.owner, existing);
  }

  const stats: OwnerStats[] = [];
  for (const [owner, ownerItems] of byOwner) {
    const total = ownerItems.length;
    const done = ownerItems.filter((i) => i.status === 'done').length;
    const overdue = ownerItems.filter(
      (i) => i.status === 'open' && i.deadline != null && i.deadline < today
    ).length;
    const rate = total > 0 ? `${Math.round((done / total) * 100)}%` : '0%';
    stats.push({ owner, total, done, overdue, rate });
  }

  return stats.sort((a, b) => a.owner.localeCompare(b.owner));
}

function formatTable(stats: OwnerStats[], label: string): string {
  const lines: string[] = [];
  lines.push(`=== Report: ${label} ===`);
  lines.push('');

  const header = `${'Owner'.padEnd(16)} ${'Total'.padEnd(6)} ${'Done'.padEnd(5)} ${'Overdue'.padEnd(8)} Rate`;
  const separator = '-'.repeat(header.length);
  lines.push(header);
  lines.push(separator);

  for (const s of stats) {
    lines.push(
      `${s.owner.padEnd(16)} ${String(s.total).padEnd(6)} ${String(s.done).padEnd(5)} ${String(s.overdue).padEnd(8)} ${s.rate}`
    );
  }

  return lines.join('\n');
}

function formatMarkdown(stats: OwnerStats[], label: string): string {
  const lines: string[] = [];
  lines.push(`## Report: ${label}`);
  lines.push('');
  lines.push('| Owner | Total | Done | Overdue | Rate |');
  lines.push('|-------|-------|------|---------|------|');

  for (const s of stats) {
    lines.push(`| ${s.owner} | ${s.total} | ${s.done} | ${s.overdue} | ${s.rate} |`);
  }

  return lines.join('\n');
}

export function registerReportCommand(program: Command): void {
  program
    .command('report')
    .description('Show aggregated report of action items by owner for a time period')
    .option('--period <period>', 'Time period: week or month', 'week')
    .option('--owner <name>', 'Filter by owner name')
    .option('--format <format>', 'Output format: table or markdown', 'table')
    .action((options: { period: string; owner?: string; format: string }) => {
      const store = openStore(program);
      const { start, end, label } = getPeriodBounds(options.period);
      const today = new Date().toISOString().slice(0, 10);

      const items = store.getItemsInPeriod(start, end, options.owner);

      if (items.length === 0) {
        console.log(`No items found for ${label}.`);
        return;
      }

      const stats = computeStats(items, today);

      let output: string;
      if (options.format === 'markdown') {
        output = formatMarkdown(stats, label);
      } else {
        output = formatTable(stats, label);
      }

      console.log(output);
    });
}
