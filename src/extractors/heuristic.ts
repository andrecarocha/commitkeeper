import type { Extractor, ExtractionResult } from '../core/types.js';

const ACTION_VERBS = new Set([
  'fix', 'deploy', 'review', 'send', 'create', 'update', 'check', 'follow',
  'schedule', 'set', 'write', 'handle', 'prepare', 'implement', 'test',
  'build', 'configure', 'migrate', 'refactor', 'investigate', 'complete',
  'finish', 'submit', 'address', 'resolve', 'coordinate', 'arrange',
  'organize', 'draft', 'share', 'discuss', 'contact', 'email', 'call',
  'meet', 'assign', 'delegate', 'prioritize', 'monitor', 'track', 'report',
  'document', 'analyze', 'help', 'verify', 'confirm', 'ensure', 'add',
  'remove', 'move', 'clean', 'merge', 'push', 'pull', 'release', 'ship',
  'launch', 'run', 'execute', 'plan', 'design', 'research', 'explore',
  'audit', 'assess', 'evaluate', 'onboard', 'integrate', 'connect',
  'sync', 'align', 'clarify', 'define', 'scope', 'estimate', 'approve',
  'sign', 'request', 'escalate', 'notify', 'inform', 'present', 'demo',
  'provide', 'deliver', 'transfer', 'migrate', 'archive', 'backup',
]);

function isActionVerb(word: string): boolean {
  return ACTION_VERBS.has(word.toLowerCase());
}

function extractDeadline(text: string): string | null {
  const byMatch = text.match(/by\s+(.+?)(?:\.|$)/i);
  if (byMatch) return byMatch[1].trim();
  const beforeMatch = text.match(/before\s+(.+?)(?:\.|$)/i);
  if (beforeMatch) return beforeMatch[1].trim();
  return null;
}

function extractTrailingOwner(text: string): string | null {
  // Match "— Name" or "- Name" at end of line (em dash or hyphen)
  const match = text.match(/(?:—|–|-)\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*$/);
  return match ? match[1].trim() : null;
}

function extractNameToVerb(text: string): { owner: string; verb: string } | null {
  const match = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+to\s+(\w+)/);
  if (match && isActionVerb(match[2])) {
    return { owner: match[1], verb: match[2] };
  }
  return null;
}

export class HeuristicExtractor implements Extractor {
  private aliases: Record<string, string[]>;
  // Reverse map: alias value -> canonical name
  private aliasMap: Map<string, string>;

  constructor(aliases: Record<string, string[]>) {
    this.aliases = aliases;
    this.aliasMap = new Map();
    for (const [canonical, aliasList] of Object.entries(aliases)) {
      for (const alias of aliasList) {
        this.aliasMap.set(alias.toLowerCase(), canonical);
      }
    }
  }

  async extract(content: string, filename: string): Promise<ExtractionResult[]> {
    const lines = content.split('\n');
    const results: ExtractionResult[] = [];
    let inActionSection = false;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // Track if we're inside an "Action Items" section (boosts confidence)
      if (/^#{1,4}\s.*action\s*items?/i.test(trimmed)) {
        inActionSection = true;
        continue;
      }
      if (/^#{1,4}\s/.test(trimmed)) {
        inActionSection = false;
        continue;
      }

      let result: ExtractionResult | null = null;

      // Priority order: most specific patterns first
      result = this.matchActionItem(trimmed);
      if (!result) result = this.matchCheckbox(trimmed);
      if (!result) result = this.matchIll(trimmed);
      if (!result) result = this.matchImGoingTo(trimmed);
      if (!result) result = this.matchNameWill(trimmed);
      if (!result) result = this.matchNameTo(trimmed);
      // Inside action item sections, also match ownerless bullets starting with action verbs
      if (!result && inActionSection) result = this.matchActionBullet(trimmed);

      if (result) {
        if (inActionSection && result.confidence < 0.9) {
          result.confidence = 0.85; // boost confidence for items in action sections
        }
        result.owner = this.resolveAlias(result.owner);
        results.push(result);
      }
    }

    return results;
  }

  private matchActionBullet(line: string): ExtractionResult | null {
    // Match "- Follow up on X" or "- Create Y dashboard" etc. in action sections
    const match = line.match(/^[-*]\s+([A-Z][a-z]+)\s+(.*)/);
    if (!match) return null;

    const firstWord = match[1].toLowerCase();
    if (!isActionVerb(firstWord)) return null;

    const action = `${match[1]} ${match[2]}`.trim();
    // Try to find an owner mentioned with "with Name" or "for Name"
    const withMatch = line.match(/(?:with|for)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*$/);

    return {
      owner: withMatch ? withMatch[1] : 'Unassigned',
      action,
      deadline: extractDeadline(line),
      confidence: 0.6,
      sourceContext: line,
    };
  }

  private matchActionItem(line: string): ExtractionResult | null {
    const match = line.match(/^(?:[-*]\s+)?(?:action\s+item|ai|todo)\s*:\s*(.+)$/i);
    if (!match) return null;

    const body = match[1];
    // Try "Name to verb..." within body
    const nameToVerb = extractNameToVerb(body);
    // Try "- Name" at end
    const trailingOwner = extractTrailingOwner(body);

    const owner = nameToVerb?.owner ?? trailingOwner;
    if (!owner) return null;

    return {
      owner,
      action: body.trim(),
      deadline: extractDeadline(body),
      confidence: 0.95,
      sourceContext: line,
    };
  }

  private matchCheckbox(line: string): ExtractionResult | null {
    // Only match unchecked boxes: - [ ]
    if (/^-\s*\[x\]/i.test(line)) return null;
    const match = line.match(/^-\s*\[\s*\]\s*(.+)$/);
    if (!match) return null;

    const body = match[1];
    const trailingOwner = extractTrailingOwner(body);
    const nameToVerb = extractNameToVerb(body);
    const owner = trailingOwner ?? nameToVerb?.owner;
    if (!owner) return null;

    // Clean action: remove trailing "- Owner"
    let action = body;
    if (trailingOwner) {
      action = body.replace(/\s*(?:—|–|-)\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s*$/, '').trim();
    }

    return {
      owner,
      action: action.trim(),
      deadline: extractDeadline(body),
      confidence: 0.9,
      sourceContext: line,
    };
  }

  private matchNameWill(line: string): ExtractionResult | null {
    const match = line.match(/^(?:[-*]\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+will\s+(\w+)\s*(.*)/);
    if (!match) return null;

    const [, name, verb, rest] = match;
    if (!isActionVerb(verb)) return null;

    const fullAction = `${verb} ${rest}`.trim();

    return {
      owner: name,
      action: fullAction,
      deadline: extractDeadline(line),
      confidence: 0.7,
      sourceContext: line,
    };
  }

  private matchNameTo(line: string): ExtractionResult | null {
    const match = line.match(/^(?:[-*]\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+to\s+(\w+)\s*(.*)/);
    if (!match) return null;

    const [, name, verb, rest] = match;
    if (!isActionVerb(verb)) return null;

    const fullAction = `${verb} ${rest}`.trim();

    return {
      owner: name,
      action: fullAction,
      deadline: extractDeadline(line),
      confidence: 0.7,
      sourceContext: line,
    };
  }

  private matchIll(line: string): ExtractionResult | null {
    const match = line.match(/^I[''\u2019]ll\s+(\w+)\s*(.*)/);
    if (!match) return null;

    const [, verb, rest] = match;
    if (!isActionVerb(verb)) return null;

    const owner = extractTrailingOwner(line);
    if (!owner) return null;

    // Clean action: remove trailing owner attribution
    let action = `${verb} ${rest}`.trim();
    action = action.replace(/\s*(?:—|–|-)\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s*$/, '').trim();

    return {
      owner,
      action,
      deadline: extractDeadline(line),
      confidence: 0.7,
      sourceContext: line,
    };
  }

  private matchImGoingTo(line: string): ExtractionResult | null {
    const match = line.match(/^I[''\u2019]m\s+going\s+to\s+(\w+)\s*(.*)/);
    if (!match) return null;

    const [, verb, rest] = match;
    if (!isActionVerb(verb)) return null;

    const owner = extractTrailingOwner(line);
    if (!owner) return null;

    // Clean action: remove trailing owner attribution
    let action = `${verb} ${rest}`.trim();
    action = action.replace(/\s*(?:—|–|-)\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s*$/, '').trim();

    return {
      owner,
      action,
      deadline: extractDeadline(line),
      confidence: 0.7,
      sourceContext: line,
    };
  }

  private resolveAlias(name: string): string {
    // Direct alias lookup (case-insensitive)
    const canonical = this.aliasMap.get(name.toLowerCase());
    if (canonical) return canonical;
    return name;
  }
}
