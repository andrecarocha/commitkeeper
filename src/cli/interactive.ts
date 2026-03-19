import { ExtractionResult } from '../core/types';

async function* readLines(stream: NodeJS.ReadableStream): AsyncGenerator<string> {
  let buffer = '';
  for await (const chunk of stream as AsyncIterable<Buffer | string>) {
    buffer += chunk.toString();
    let idx: number;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      yield buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
    }
  }
  if (buffer) yield buffer.replace(/\r$/, '');
}

export async function interactiveReview(
  items: ExtractionResult[],
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<ExtractionResult[]> {
  // Sort by confidence descending
  const sorted = [...items].sort((a, b) => b.confidence - a.confidence);
  const confirmed: ExtractionResult[] = [];

  const lines = readLines(input);

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const num = `[${i + 1}/${sorted.length}]`;
    const deadline = item.deadline ? ` (due: ${item.deadline})` : '';

    output.write(`\n${num} ${item.owner} → "${item.action}"${deadline}\n`);
    output.write(`      confidence: ${item.confidence} | source: ${item.sourceContext}\n`);
    output.write('      (c)onfirm  (e)dit  (d)iscard  ? ');

    const { value: answerRaw } = await lines.next();
    const answer = (answerRaw ?? '').trim().toLowerCase();

    if (answer === 'c' || answer === 'confirm') {
      confirmed.push(item);
      output.write('      ✓ Confirmed\n');
    } else if (answer === 'e' || answer === 'edit') {
      output.write('      Owner [' + item.owner + ']: ');
      const { value: ownerRaw } = await lines.next();
      const newOwner = (ownerRaw ?? '').trim() || item.owner;

      output.write('      Action [' + item.action + ']: ');
      const { value: actionRaw } = await lines.next();
      const newAction = (actionRaw ?? '').trim() || item.action;

      output.write('      Deadline [' + (item.deadline || 'none') + ']: ');
      const { value: deadlineRaw } = await lines.next();
      const newDeadline = (deadlineRaw ?? '').trim() || item.deadline || '';

      confirmed.push({
        ...item,
        owner: newOwner,
        action: newAction,
        deadline: newDeadline || null,
      });
      output.write('      ✓ Confirmed (edited)\n');
    } else {
      output.write('      ✗ Discarded\n');
    }
  }

  return confirmed;
}
