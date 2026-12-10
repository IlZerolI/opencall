import zlib from 'node:zlib';

/**
 * Minimal, dependency-free PDF text extraction.
 * Handles the common case of Flate-compressed content streams with Tj/TJ
 * operators. Returns null when no usable text is found so the caller can
 * ask the user to paste the announcement text instead.
 */
export function extractPdfText(buffer: Buffer): string | null {
  const raw = buffer.toString('latin1');
  const streams: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const chunk = match[1];
    if (!chunk) continue;
    const bytes = Buffer.from(chunk, 'latin1');
    let decoded: string | null = null;
    try {
      decoded = zlib.inflateSync(bytes).toString('latin1');
    } catch {
      // Uncompressed stream — use it if it looks like PDF content.
      if (/\bTj\b|\bTJ\b|\bBT\b/.test(chunk)) decoded = chunk;
    }
    if (decoded && /\bTj\b|\bTJ\b/.test(decoded)) streams.push(decoded);
  }
  if (!streams.length) return null;
  const text = streams.map(extractTextOperators).join('\n');
  const cleaned = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length >= 40 ? cleaned : null;
}

function decodePdfLiteral(value: string): string {
  return value
    .replace(/\\([nrtbf()\\])/g, (_m, ch: string) => {
      switch (ch) {
        case 'n':
          return '\n';
        case 'r':
          return '\r';
        case 't':
          return '\t';
        case 'b':
          return '\b';
        case 'f':
          return '\f';
        default:
          return ch;
      }
    })
    .replace(/\\([0-7]{1,3})/g, (_m, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextOperators(stream: string): string {
  const out: string[] = [];
  // (literal) Tj
  for (const m of stream.matchAll(/\(((?:\\.|[^\\()])*)\)\s*Tj/g)) {
    out.push(decodePdfLiteral(m[1] ?? ''));
  }
  // [(a) -1 (b)] TJ
  for (const m of stream.matchAll(/\[((?:[^\][])*)\]\s*TJ/g)) {
    const inner = m[1] ?? '';
    const parts: string[] = [];
    for (const piece of inner.matchAll(/\(((?:\\.|[^\\()])*)\)/g)) {
      parts.push(decodePdfLiteral(piece[1] ?? ''));
    }
    if (parts.length) out.push(parts.join(''));
  }
  // Preserve rough line structure from text positioning operators.
  return out.join(' ').replace(/\s*Td\s*|\s*TD\s*/g, '\n');
}
