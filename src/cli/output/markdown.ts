import { ActionItem } from '../../core/types';

export function formatMarkdown(items: ActionItem[]): string {
  if (items.length === 0) return 'No items found.';

  return items
    .map((item) => {
      const deadline = item.deadline ? `due: ${item.deadline}` : 'no deadline';
      return `- **${item.id}** | ${item.owner} | ${item.action} | ${deadline} | ${item.status}`;
    })
    .join('\n');
}
