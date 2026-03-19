// tests/cli/interactive.test.ts
import { describe, it, expect } from 'vitest';
import { interactiveReview } from '../../src/cli/interactive';
import { Readable, Writable } from 'stream';
import { ExtractionResult } from '../../src/core/types';

function createMockStreams(inputs: string[]) {
  let inputIndex = 0;
  const input = new Readable({
    read() {
      if (inputIndex < inputs.length) {
        this.push(inputs[inputIndex] + '\n');
        inputIndex++;
      } else {
        this.push(null);
      }
    },
  });

  let output = '';
  const outputStream = new Writable({
    write(chunk, _encoding, callback) {
      output += chunk.toString();
      callback();
    },
  });

  return { input, output: outputStream, getOutput: () => output };
}

const sampleItems: ExtractionResult[] = [
  { owner: 'Alice', action: 'Fix billing bug', deadline: '2026-03-18', confidence: 0.95, sourceContext: 'line 42' },
  { owner: 'Bob', action: 'Deploy hotfix', deadline: null, confidence: 0.7, sourceContext: 'line 55' },
];

describe('interactiveReview', () => {
  it('confirms items with "c"', async () => {
    const { input, output } = createMockStreams(['c', 'c']);
    const result = await interactiveReview(sampleItems, input, output);
    expect(result).toHaveLength(2);
    expect(result[0].owner).toBe('Alice');
    expect(result[1].owner).toBe('Bob');
  });

  it('discards items with "d"', async () => {
    const { input, output } = createMockStreams(['d', 'd']);
    const result = await interactiveReview(sampleItems, input, output);
    expect(result).toHaveLength(0);
  });

  it('mixes confirm and discard', async () => {
    const { input, output } = createMockStreams(['c', 'd']);
    const result = await interactiveReview(sampleItems, input, output);
    expect(result).toHaveLength(1);
    expect(result[0].owner).toBe('Alice');
  });

  it('sorts items by confidence descending', async () => {
    const { input, output, getOutput } = createMockStreams(['c', 'c']);
    await interactiveReview(sampleItems, input, output);
    const outputText = getOutput();
    // Alice (0.95) should appear before Bob (0.7)
    const alicePos = outputText.indexOf('Alice');
    const bobPos = outputText.indexOf('Bob');
    expect(alicePos).toBeLessThan(bobPos);
  });
});
