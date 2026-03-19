import { execFile } from 'child_process';
import { ExtractionResult, Extractor } from '../core/types';

const MAX_FILE_SIZE = 100 * 1024; // 100KB

function execFilePromise(cmd: string, args: string[], opts: object): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, opts, (err, stdout, _stderr) => {
      if (err) {
        reject(err);
      } else {
        resolve(stdout as string);
      }
    });
  });
}

export class ClaudeCodeExtractor implements Extractor {
  async extract(content: string, filename: string): Promise<ExtractionResult[]> {
    if (content.length > MAX_FILE_SIZE) {
      throw new Error(
        `File "${filename}" is too large for LLM extraction (${Math.round(content.length / 1024)}KB). ` +
        'Use --mode heuristic or split the file.'
      );
    }

    const prompt = `Extract action items from this meeting transcript.
Return ONLY a JSON array: [{"owner": "...", "action": "...", "deadline": "..." or null}]
No markdown, no explanation.`;

    let stdout: string;
    try {
      stdout = await execFilePromise('claude', ['-p', prompt], {
        input: content,
        encoding: 'utf-8',
        maxBuffer: 10 * 1024 * 1024,
      });
    } catch (err: any) {
      if (err.code === 'ENOENT') {
        throw new Error('Claude Code CLI not found. Install it or use --mode heuristic');
      }
      throw err;
    }

    // Clean response: strip markdown fences and preamble text
    let cleaned = stdout.trim();
    // Strip markdown code fences
    cleaned = cleaned.replace(/^```json?\n?/m, '').replace(/\n?```\s*$/m, '');
    // Strip preamble (text before the JSON array)
    const arrayStart = cleaned.indexOf('[');
    if (arrayStart > 0) {
      cleaned = cleaned.slice(arrayStart);
    }

    try {
      const items = JSON.parse(cleaned);
      return items.map((item: any) => ({
        owner: item.owner || 'Unknown',
        action: item.action || '',
        deadline: item.deadline || null,
        confidence: 0.85,
        sourceContext: '',
      }));
    } catch {
      throw new Error(
        'Failed to parse Claude response. Try --mode heuristic.\n' +
        `Response was: ${stdout.slice(0, 200)}`
      );
    }
  }
}
