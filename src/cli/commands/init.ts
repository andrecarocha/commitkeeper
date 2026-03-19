// src/cli/commands/init.ts
import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { saveConfig, DEFAULT_CONFIG } from '../../config';

export function registerInitCommand(program: Command): void {
  program
    .command('init')
    .description('Initialize CommitKeeper in the current directory')
    .action(() => {
      const workDir = process.env.CK_DIR ?? process.cwd();

      // 1. Create .commitkeeper/ directory
      const ckDir = path.join(workDir, '.commitkeeper');
      fs.mkdirSync(ckDir, { recursive: true });

      // 2. Write default .commitkeeper.yaml
      saveConfig(workDir, { ...DEFAULT_CONFIG });

      // 3. Update .gitignore
      const gitignorePath = path.join(workDir, '.gitignore');
      let content = '';
      if (fs.existsSync(gitignorePath)) {
        content = fs.readFileSync(gitignorePath, 'utf-8');
      }
      if (!content.includes('.commitkeeper/')) {
        // Ensure there's a newline separator if file has content
        if (content.length > 0 && !content.endsWith('\n')) {
          content += '\n';
        }
        content += '.commitkeeper/\n';
        fs.writeFileSync(gitignorePath, content);
      }

      console.log('CommitKeeper initialized successfully.');
      console.log(`  Created: ${ckDir}`);
      console.log(`  Created: ${path.join(workDir, '.commitkeeper.yaml')}`);
      console.log(`  Updated: ${gitignorePath}`);
    });
}
