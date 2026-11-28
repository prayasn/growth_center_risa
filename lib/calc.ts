// Safe arithmetic evaluator for the copilot's `calculate` tool (no eval).
// Supports plain numbers (no thousands separators), + - * / ^ %, parentheses, and round(x[,d]), min, max, abs, sqrt.
export function calculate(expr: string): number {
  const src = String(expr).replace(/₹/g, '').replace(/_/g, '').trim();
  let i = 0;
  const peek = () => src[i];
  const skip = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const fail = (m: string) => { throw new Error(`${m} at position ${i} in "${expr}"`); };
  function parseExpr(): number { let v = parseTerm(); skip(); while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; skip(); } return v; }
  function parseTerm(): number { let v = parsePow(); skip(); while (peek() === '*' || peek() === '/') { const op = src[i++]; const r = parsePow(); if (op === '/' && r === 0) fail('Division by zero'); v = op === '*' ? v * r : v / r; skip(); } return v; }
  function parsePow(): number { const b = parseUnary(); skip(); if (peek() === '^') { i++; return Math.pow(b, parsePow()); } return b; }
  function parseUnary(): number { skip(); if (peek() === '-') { i++; return -parseUnary(); } if (peek() === '+') { i++; return parseUnary(); } return parsePostfix(); }
  function parsePostfix(): number { let v = parseAtom(); skip(); while (peek() === '%') { i++; v = v / 100; skip(); } return v; }
  function parseAtom(): number {
    skip();
    if (peek() === '(') { i++; const v = parseExpr(); skip(); if (peek() !== ')') fail('Missing )'); i++; return v; }
    const fm = /^[a-z]+/i.exec(src.slice(i));
    if (fm) {
      const name = fm[0].toLowerCase(); i += fm[0].length; skip();
      if (peek() !== '(') fail(`Expected ( after ${name}`); i++;
      const args: number[] = [parseExpr()]; skip();
      while (peek() === ',') { i++; args.push(parseExpr()); skip(); }
      if (peek() !== ')') fail('Missing )'); i++;
      switch (name) {
        case 'round': { const d = args[1] ?? 0; return Math.round(args[0] * 10 ** d) / 10 ** d; }
        case 'min': return Math.min(...args); case 'max': return Math.max(...args);
        case 'abs': return Math.abs(args[0]); case 'sqrt': return Math.sqrt(args[0]);
        default: fail(`Unknown function ${name}`);
      }
    }
    const m = /^\d+(\.\d+)?([eE][-+]?\d+)?/.exec(src.slice(i));
    if (!m) fail('Expected a number');
    i += m![0].length; return Number(m![0]);
  }
  const v = parseExpr(); skip();
  if (i < src.length) fail('Unexpected character');
  if (!Number.isFinite(v)) throw new Error('Result is not a finite number');
  return v;
}
