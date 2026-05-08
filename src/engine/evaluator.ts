import type { ASTNode } from './parser';
import { isValidCellId } from './utils';

export type CellValue = number | string | boolean;

export class EvalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EvalError';
  }
}

export interface EvalContext {
  getValue(id: string): CellValue;
}

function toNumber(v: CellValue): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    if (v === '') return 0;
    const n = Number(v);
    if (Number.isNaN(n)) throw new EvalError(`Cannot convert "${v}" to number`);
    return n;
  }
  throw new EvalError('Invalid value');
}

export function evaluate(node: ASTNode, ctx: EvalContext): CellValue {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'string':
      return node.value;
    case 'ref': {
      if (!isValidCellId(node.id)) throw new EvalError(`#REF: ${node.id}`);
      return ctx.getValue(node.id);
    }
    case 'unary': {
      const v = toNumber(evaluate(node.operand, ctx));
      return node.op === '-' ? -v : v;
    }
    case 'binary': {
      const l = toNumber(evaluate(node.left, ctx));
      const r = toNumber(evaluate(node.right, ctx));
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          if (r === 0) throw new EvalError('#DIV/0');
          return l / r;
      }
      break;
    }
    case 'call':
      return callFunction(node.name, node.args, ctx);
  }
  throw new EvalError('Unknown node type');
}

function evalArgsAsNumbers(args: ASTNode[], ctx: EvalContext): number[] {
  return args.map((a) => toNumber(evaluate(a, ctx)));
}

function callFunction(name: string, args: ASTNode[], ctx: EvalContext): CellValue {
  switch (name) {
    case 'SUM': {
      const nums = evalArgsAsNumbers(args, ctx);
      return nums.reduce((a, b) => a + b, 0);
    }
    case 'AVG':
    case 'AVERAGE': {
      const nums = evalArgsAsNumbers(args, ctx);
      if (nums.length === 0) throw new EvalError('AVG requires at least one argument');
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    case 'MIN': {
      const nums = evalArgsAsNumbers(args, ctx);
      if (nums.length === 0) throw new EvalError('MIN requires at least one argument');
      return Math.min(...nums);
    }
    case 'MAX': {
      const nums = evalArgsAsNumbers(args, ctx);
      if (nums.length === 0) throw new EvalError('MAX requires at least one argument');
      return Math.max(...nums);
    }
    case 'COUNT': {
      return args.length;
    }
    case 'ABS': {
      if (args.length !== 1) throw new EvalError('ABS expects 1 argument');
      return Math.abs(toNumber(evaluate(args[0], ctx)));
    }
    case 'ROUND': {
      if (args.length === 1) return Math.round(toNumber(evaluate(args[0], ctx)));
      if (args.length === 2) {
        const v = toNumber(evaluate(args[0], ctx));
        const d = toNumber(evaluate(args[1], ctx));
        const factor = Math.pow(10, d);
        return Math.round(v * factor) / factor;
      }
      throw new EvalError('ROUND expects 1 or 2 arguments');
    }
    case 'IF': {
      if (args.length !== 3) throw new EvalError('IF expects 3 arguments');
      const cond = toNumber(evaluate(args[0], ctx));
      return cond !== 0 ? evaluate(args[1], ctx) : evaluate(args[2], ctx);
    }
    default:
      throw new EvalError(`Unknown function: ${name}`);
  }
}
