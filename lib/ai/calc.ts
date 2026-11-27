/**
 * Safe arithmetic evaluator for the AI analyst's `calculate` tool.
 * Supports numbers, + - * / % ^, parentheses, unary minus and
 * min/max/round/abs/sqrt. Commas separate function arguments (no thousands
 * separators). No identifiers, no eval.
 */
type Tok = { t: "num"; v: number } | { t: "op"; v: string } | { t: "fn"; v: string } | { t: "("; } | { t: ")" } | { t: "," };
const FNS: Record<string, (...a: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt,
  round: (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
};
function tokenize(src: string): Tok[] {
  const s = src.replace(/[₹_\s]/g, "");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) { let j = i; while (j < s.length && /[0-9.eE]/.test(s[j])) j++; const v = Number(s.slice(i, j)); if (!Number.isFinite(v)) throw new Error(`Bad number "${s.slice(i, j)}"`); out.push({ t: "num", v }); i = j; continue; }
    if (/[a-z]/i.test(c)) { let j = i; while (j < s.length && /[a-z]/i.test(s[j])) j++; const name = s.slice(i, j).toLowerCase(); if (!FNS[name]) throw new Error(`Unknown function "${name}"`); out.push({ t: "fn", v: name }); i = j; continue; }
    if ("+-*/%^".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(") { out.push({ t: "(" }); i++; continue; }
    if (c === ")") { out.push({ t: ")" }); i++; continue; }
    if (c === "," || c === ";") { out.push({ t: "," }); i++; continue; }
    throw new Error(`Unexpected character "${c}"`);
  }
  return out;
}
export function evaluate(expr: string): number {
  if (expr.length > 500) throw new Error("Expression too long");
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const parseExpr = (): number => { let v = parseTerm(); while (peek()?.t === "op" && "+-".includes((peek() as { v: string }).v)) { const op = (toks[p++] as { v: string }).v; const r = parseTerm(); v = op === "+" ? v + r : v - r; } return v; };
  const parseTerm = (): number => { let v = parseFactor(); while (peek()?.t === "op" && "*/%".includes((peek() as { v: string }).v)) { const op = (toks[p++] as { v: string }).v; const r = parseFactor(); v = op === "*" ? v * r : op === "/" ? v / r : v % r; } return v; };
  const parseFactor = (): number => { const b = parseUnary(); if (peek()?.t === "op" && (peek() as { v: string }).v === "^") { p++; return b ** parseFactor(); } return b; };
  const parseUnary = (): number => { const t = peek(); if (t?.t === "op" && (t.v === "-" || t.v === "+")) { p++; const v = parseUnary(); return t.v === "-" ? -v : v; } return parsePrimary(); };
  const parsePrimary = (): number => {
    const t = toks[p++];
    if (!t) throw new Error("Unexpected end of expression");
    if (t.t === "num") return t.v;
    if (t.t === "(") { const v = parseExpr(); if (toks[p++]?.t !== ")") throw new Error("Missing )"); return v; }
    if (t.t === "fn") {
      if (toks[p++]?.t !== "(") throw new Error(`Expected ( after ${t.v}`);
      const args: number[] = [parseExpr()];
      while (peek()?.t === ",") { p++; args.push(parseExpr()); }
      if (toks[p++]?.t !== ")") throw new Error("Missing )");
      return FNS[t.v](...args);
    }
    throw new Error("Unexpected token");
  };
  const v = parseExpr();
  if (p !== toks.length) throw new Error("Unexpected trailing input");
  if (!Number.isFinite(v)) throw new Error("Result is not a finite number (division by zero?)");
  return v;
}
