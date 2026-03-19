// src/cli/commands/scan.ts
import { Command } from 'commander';
import * as fs from 'fs';
import { globSync } from 'glob';
import { openStore, getWorkDir } from '../helpers';
import { loadConfig } from '../../config';
import { createExtractor, parseSourceMetadata } from '../../core/extractor';
import { fingerprint } from '../../core/deduplicator';
import { resolveDate } from '../../core/dates';
import { interactiveReview } from '../interactive';
import type { Config } from '../../core/types';

export function registerScanCommand(program: Command): void {
  program
    .command('scan [glob]')
    .description('Scan files for action items')
    .option('--interactive', 'Review each extracted item interactively')
    .option('--mode <mode>', 'Extraction mode: heuristic, claude-code, hybrid')
    .option('--force', 'Force rescan even if file has not changed')
    .action(async (globArg: string | undefined, options: { interactive?: boolean; mode?: string; force?: boolean }) => {
      const workDir = getWorkDir();
      const config = loadConfig(workDir);

      // Override extraction mode if --mode is provided
      if (options.mode) {
        config.extraction.mode = options.mode as Config['extraction']['mode'];
      }

      // Resolve glob patterns
      let patterns: string[] = [];
      if (globArg) {
        patterns = [globArg];
      } else if (config.scan.patterns.length > 0) {
        patterns = config.scan.patterns;
      } else {
        console.error('Error: No glob pattern provided and no scan.patterns configured.');
        process.exit(1);
      }

      // Expand globs, resolve relative to workDir
      const excludePatterns = config.scan.exclude;
      let files: string[] = [];
      for (const pattern of patterns) {
        const matched = globSync(pattern, {
          cwd: workDir,
          absolute: true,
          ignore: excludePatterns,
        });
        files.push(...matched);
      }

      // Deduplicate file list
      files = [...new Set(files)];

      if (files.length === 0) {
        console.log('No files matched.');
        return;
      }

      const store = openStore(program);
      const extractor = createExtractor(config);

      let totalAdded = 0;
      let totalSkippedDupes = 0;
      let filesScanned = 0;
      let filesSkipped = 0;

      for (const file of files) {
        const stat = fs.statSync(file);
        const mtimeMs = Math.floor(stat.mtimeMs);

        // Check if file needs scanning
        if (!options.force && !store.shouldScan(file, mtimeMs)) {
          filesSkipped++;
          continue;
        }

        const content = fs.readFileSync(file, 'utf-8');
        const sourceMeta = parseSourceMetadata(file);
        let results = await extractor.extract(content, file);

        // In interactive mode, let the user confirm/edit/discard each item
        if (options.interactive) {
          results = await interactiveReview(results);
        }

        let addedInFile = 0;
        let skippedInFile = 0;

        for (const result of results) {
          const deadline = resolveDate(result.deadline, sourceMeta.date);
          const fp = fingerprint(result, file);
          const now = new Date().toISOString();

          try {
            store.insert({
              owner: result.owner,
              action: result.action,
              deadline,
              source_file: file,
              source_meeting: sourceMeta.meeting,
              source_date: sourceMeta.date,
              status: 'open',
              snoozed_until: null,
              drop_reason: null,
              fingerprint: fp,
              notes: '',
              created_at: now,
              updated_at: now,
            });
            addedInFile++;
          } catch (err: unknown) {
            // Duplicate fingerprint → unique constraint violation
            if (err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
              skippedInFile++;
            } else {
              throw err;
            }
          }
        }

        store.recordScan(file, mtimeMs);
        filesScanned++;
        totalAdded += addedInFile;
        totalSkippedDupes += skippedInFile;
      }

      const parts: string[] = [];
      parts.push(`Scanned ${filesScanned} file${filesScanned !== 1 ? 's' : ''}.`);
      parts.push(`Added ${totalAdded} item${totalAdded !== 1 ? 's' : ''}`);
      if (totalSkippedDupes > 0) {
        parts.push(`skipped ${totalSkippedDupes} duplicate${totalSkippedDupes !== 1 ? 's' : ''}`);
      }
      if (filesSkipped > 0) {
        parts.push(`(${filesSkipped} file${filesSkipped !== 1 ? 's' : ''} skipped — unchanged)`);
      }
      console.log(parts.join(', ') + '.');
    });
}
