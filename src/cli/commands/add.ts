// src/cli/commands/add.ts
import { Command } from 'commander';
import { fingerprint } from '../../core/deduplicator';
import { openStore } from '../helpers';

export function registerAddCommand(program: Command): void {
  program
    .command('add <action>')
    .description('Add a new action item manually')
    .requiredOption('--owner <name>', 'Owner of the action item')
    .option('--due <date>', 'Deadline date (YYYY-MM-DD)')
    .action((action: string, options: { owner: string; due?: string }) => {
      const store = openStore(program);
      const now = new Date().toISOString();

      const fp = fingerprint({ owner: options.owner, action, deadline: options.due ?? null, confidence: 1, sourceContext: '' }, null);

      const item = store.insert({
        owner: options.owner,
        action,
        deadline: options.due ?? null,
        source_file: null,
        source_meeting: null,
        source_date: null,
        status: 'open',
        snoozed_until: null,
        drop_reason: null,
        fingerprint: fp,
        notes: '',
        created_at: now,
        updated_at: now,
      });

      console.log(`Added: ${item.id}`);
      console.log(`  Owner: ${item.owner}`);
      console.log(`  Action: ${item.action}`);
      if (item.deadline) {
        console.log(`  Due: ${item.deadline}`);
      }
    });
}
