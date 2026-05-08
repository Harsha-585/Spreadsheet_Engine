export type ASTNode =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ref'; id: string }
  | { type: 'unary'; op: '+' | '-'; operand: ASTNode }
  | { type: 'binary'; op: '+' | '-' | '*' | '/'; left: ASTNode; right: ASTNode }
  | { type: 'call'; name: string; args: ASTNode[] };

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '(' | ')' | ',' };

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let str = '';
      while (j < input.length && input[j] !== '"') {
        if (input[j] === '\\' && j + 1 < input.length) {
          str += input[j + 1];
          j += 2;
        } else {
          str += input[j];
          j++;
        }
      }
      if (j >= input.length) throw new ParseError('Unterminated string');
      tokens.push({ type: 'string', value: str });
      i = j + 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dotCount = 0;
      while (j < input.length && /[0-9.]/.test(input[j])) {
        if (input[j] === '.') dotCount++;
        j++;
      }
      if (dotCount > 1) throw new ParseError(`Invalid number: ${input.slice(i, j)}`);
      const value = parseFloat(input.slice(i, j));
      if (Number.isNaN(value)) throw new ParseError(`Invalid number: ${input.slice(i, j)}`);
      tokens.push({ type: 'number', value });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j++;
      tokens.push({ type: 'ident', value: input.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')' || ch === ',') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new ParseError(`Unexpected character: '${ch}'`);
  }
  return tokens;
}

class Parser {
  private pos = 0;
  private tokens: Token[];
  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | null {
    return this.tokens[this.pos] ?? null;
  }
  private consume(): Token {
    const t = this.tokens[this.pos++];
    if (!t) throw new ParseError('Unexpected end of expression');
    return t;
  }
  private match(type: Token['type'], value?: string): boolean {
    const t = this.peek();
    if (!t || t.type !== type) return false;
    if (value !== undefined && (t as { value: unknown }).value !== value) return false;
    return true;
  }

  parse(): ASTNode {
    const node = this.parseExpression();
    if (this.pos < this.tokens.length) {
      throw new ParseError(`Unexpected token at end of expression`);
    }
    return node;
  }

  private parseExpression(): ASTNode {
    return this.parseAddSub();
  }

  private parseAddSub(): ASTNode {
    let left = this.parseMulDiv();
    while (this.match('op', '+') || this.match('op', '-')) {
      const op = (this.consume() as { value: '+' | '-' }).value;
      const right = this.parseMulDiv();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseMulDiv(): ASTNode {
    let left = this.parseUnary();
    while (this.match('op', '*') || this.match('op', '/')) {
      const op = (this.consume() as { value: '*' | '/' }).value;
      const right = this.parseUnary();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    if (this.match('op', '+') || this.match('op', '-')) {
      const op = (this.consume() as { value: '+' | '-' }).value;
      const operand = this.parseUnary();
      return { type: 'unary', op, operand };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ASTNode {
    const t = this.peek();
    if (!t) throw new ParseError('Unexpected end of expression');

    if (t.type === 'number') {
      this.consume();
      return { type: 'number', value: t.value };
    }
    if (t.type === 'string') {
      this.consume();
      return { type: 'string', value: t.value };
    }
    if (t.type === 'op' && t.value === '(') {
      this.consume();
      const expr = this.parseExpression();
      if (!this.match('op', ')')) throw new ParseError("Expected ')'");
      this.consume();
      return expr;
    }
    if (t.type === 'ident') {
      this.consume();
      // function call?
      if (this.match('op', '(')) {
        this.consume();
        const args: ASTNode[] = [];
        if (!this.match('op', ')')) {
          args.push(this.parseExpression());
          while (this.match('op', ',')) {
            this.consume();
            args.push(this.parseExpression());
          }
        }
        if (!this.match('op', ')')) throw new ParseError("Expected ')'");
        this.consume();
        return { type: 'call', name: t.value.toUpperCase(), args };
      }
      // cell reference: must match Letter+Digit+
      if (/^[A-Za-z]+\d+$/.test(t.value)) {
        return { type: 'ref', id: t.value.toUpperCase() };
      }
      // bare identifier without args/digits → treat as boolean-ish or error
      const upper = t.value.toUpperCase();
      if (upper === 'TRUE') return { type: 'number', value: 1 };
      if (upper === 'FALSE') return { type: 'number', value: 0 };
      throw new ParseError(`Unknown identifier: ${t.value}`);
    }
    throw new ParseError(`Unexpected token: ${JSON.stringify(t)}`);
  }
}

export function parseFormula(formula: string): ASTNode {
  const body = formula.startsWith('=') ? formula.slice(1) : formula;
  if (body.trim() === '') throw new ParseError('Empty formula');
  const tokens = tokenize(body);
  if (tokens.length === 0) throw new ParseError('Empty formula');
  return new Parser(tokens).parse();
}

export function collectRefs(node: ASTNode, out: Set<string> = new Set()): Set<string> {
  switch (node.type) {
    case 'ref':
      out.add(node.id);
      break;
    case 'unary':
      collectRefs(node.operand, out);
      break;
    case 'binary':
      collectRefs(node.left, out);
      collectRefs(node.right, out);
      break;
    case 'call':
      for (const a of node.args) collectRefs(a, out);
      break;
  }
  return out;
}
