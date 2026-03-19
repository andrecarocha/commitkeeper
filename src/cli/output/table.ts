import chalk from 'chalk';
import { ActionItem } from '../../core/types';

const TODAY = new Date().toISOString().slice(0, 10);

function pad(str: string, width: number): string {
  const plain = str.replace(/\x1B\[[0-9;]*m/g, '');
  const padded = plain.length >= width ? plain.slice(0, width) : plain + ' '.repeat(width - plain.length);
  return str.replace(plain, padded.slice(0, width));
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function colorStatus(status: ActionItem['status'], text: string): string {
  if (status === 'done') return chalk.green(text);
  if (status === 'dropped') return chalk.dim(text);
  return text;
}

function colorDeadline(deadline: string | null, status: ActionItem['status']): string {
  if (!deadline) return '            ';
  const display = deadline.padEnd(12);
  if (status === 'done' || status === 'dropped') return display;
  if (deadline < TODAY) return chalk.red(display);
  return display;
}

export function formatTable(items: ActionItem[]): string {
  if (items.length === 0) return 'No items found.';

  const header =
    'ID      ' +
    'Owner           ' +
    'Action                                   ' +
    'Deadline     ' +
    'Status  ';

  const separator =
    '─'.repeat(7) + ' ' +
    '─'.repeat(15) + ' ' +
    '─'.repeat(40) + ' ' +
    '─'.repeat(12) + ' ' +
    '─'.repeat(8);

  const rows = items.map((item) => {
    const id = item.id.slice(0, 7).padEnd(7);
    const owner = truncate(item.owner, 15).padEnd(15);
    const action = truncate(item.action, 40).padEnd(40);
    const deadline = colorDeadline(item.deadline, item.status);
    const status = item.status.slice(0, 8).padEnd(8);

    const line = `${id} ${owner} ${action} ${deadline} ${status}`;
    return colorStatus(item.status, line);
  });

  return [header, separator, ...rows].join('\n');
}
