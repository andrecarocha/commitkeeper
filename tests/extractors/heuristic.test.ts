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
        'Action item: Victor to fix 5 Urgent SLA-breaching tickets in QP Billing by March 18th.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
      expect(results[0].confidence).toBe(0.95);
    });

    it('extracts "AI: Name to verb..."', async () => {
      const results = await extractor.extract(
        'AI: Victor to update the status page before noon.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
    });

    it('extracts "TODO: verb..." with owner after dash', async () => {
      const results = await extractor.extract(
        'TODO: Review the new onboarding flow - Andre',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });
  });

  describe('pattern: checkbox', () => {
    it('extracts "- [ ] task - Owner"', async () => {
      const results = await extractor.extract(
        '- [ ] Schedule post-mortem for Friday - Victor',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Victor');
      expect(results[0].confidence).toBe(0.9);
    });

    it('ignores checked boxes', async () => {
      const results = await extractor.extract(
        '- [x] Already done task - Victor',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe('pattern: Name will/to verb', () => {
    it('extracts "Name will verb..."', async () => {
      const results = await extractor.extract(
        'Daniella will follow up with legal about the compliance review.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Daniella');
      expect(results[0].confidence).toBe(0.7);
    });

    it('extracts "Name to verb..."', async () => {
      const results = await extractor.extract(
        'Andre to deploy the hotfix before end of week.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });

    it('filters non-action verbs', async () => {
      const results = await extractor.extract(
        'Victor will be late to the meeting.',
        'test.md'
      );
      expect(results).toHaveLength(0);
    });
  });

  describe("pattern: I'll / I'm going to", () => {
    it("extracts \"I'll verb...\" with speaker context", async () => {
      const results = await extractor.extract(
        "I'll handle the migration scripts tomorrow. — Daniella",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Daniella');
      expect(results[0].confidence).toBe(0.7);
    });

    it("extracts \"I'm going to verb...\"", async () => {
      const results = await extractor.extract(
        "I'm going to review the PR this afternoon. — Andre",
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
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
      expect(owners).toContain('Victor');
      expect(owners).toContain('Daniella');
      expect(owners).toContain('Andre');
    });
  });

  describe('owner aliases', () => {
    it('resolves aliases to canonical name', async () => {
      const aliasExtractor = new HeuristicExtractor({
        'Andre': ['Andre Rocha', 'AR'],
      });
      const results = await aliasExtractor.extract(
        'Andre Rocha will review the PR.',
        'test.md'
      );
      expect(results).toHaveLength(1);
      expect(results[0].owner).toBe('Andre');
    });
  });
});
