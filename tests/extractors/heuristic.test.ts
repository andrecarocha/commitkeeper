// tests/extractors/heuristic.test.ts
import { describe, it, expect } from 'vitest';
import { HeuristicExtractor } from '../../src/extractors/heuristic';
import * as fs from 'fs';
import * as path from 'path';

describe('HeuristicExtractor', () => {
  const extractor = new HeuristicExtractor({});

  describe('pattern: Action item / TODO / AI', () => {
    it('extracts "Action item: Name to verb..."', async () => {
      const results = await extractor.extract(
        'Action item: Alice to fix 5 Urgent SLA-breaching tickets in Billing Module by March 18th.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Alice');
      expect(results[0].confidence).toBe(0.95);
    });

    it('extracts "AI: Name to verb..."', async () => {
      const results = await extractor.extract(
        'AI: Alice to update the status page before noon.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Alice');
    });

    it('extracts "TODO: verb..." with owner after dash', async () => {
      const results = await extractor.extract(
        'TODO: Review the new onboarding flow - Bob',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Bob');
    });
  });

  describe('pattern: checkbox', () => {
    it('extracts "- [ ] task - Owner"', async () => {
      const results = await extractor.extract(
        '- [ ] Schedule post-mortem for Friday - Alice',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Alice');
      expect(results[0].confidence).toBe(0.9);
    });

    it('ignores checked boxes', async () => {
      const results = await extractor.extract(
        '- [x] Already done task - Alice',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe('pattern: Name will/to verb', () => {
    it('extracts "Name will verb..."', async () => {
      const results = await extractor.extract(
        'Carol will follow up with legal about the compliance review.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Carol');
      expect(results[0].confidence).toBe(0.7);
    });

    it('extracts "Name to verb..."', async () => {
      const results = await extractor.extract(
        'Bob to deploy the hotfix before end of week.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Bob');
    });

    it('filters non-action verbs', async () => {
      const results = await extractor.extract(
        'Alice will be late to the meeting.',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe("pattern: I'll / I'm going to", () => {
    it("extracts \"I'll verb...\" with speaker context", async () => {
      const results = await extractor.extract(
        "I'll handle the migration scripts tomorrow. — Carol",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Carol');
      expect(results[0].confidence).toBe(0.7);
    });

    it("extracts \"I'm going to verb...\"", async () => {
      const results = await extractor.extract(
        "I'm going to review the PR this afternoon. — Bob",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Bob');
    });
  });

  describe('fixture: sample-transcript.md', () => {
    it('extracts multiple items from full transcript', async () => {
      const content = fs.readFileSync(
        path.join(__dirname, '../fixtures/sample-transcript.md'), 'utf-8'
      );
      const results = await extractor.extract(content, 'sample-transcript.md');
      expect(results.length).toBeGreaterThanOrEqual(4);
      const owners = results.map(r => r.owner);
      expect(owners).toContain('Alice');
      expect(owners).toContain('Carol');
      expect(owners).toContain('Bob');
    });
  });

  describe('owner aliases', () => {
    it('resolves aliases to canonical name', async () => {
      const aliasExtractor = new HeuristicExtractor({
        'Bob': ['Bob Smith', 'BS'],
      });
      const results = await aliasExtractor.extract(
        'Bob Smith will review the PR.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Bob');
    });
  });
});
