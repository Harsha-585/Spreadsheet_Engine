import { parseFormula, collectRefs, ParseError, type ASTNode } from './parser';
import { evaluate, EvalError, type CellValue } from './evaluator';

export type CellError =
  | { kind: 'CIRCULAR' }
  | { kind: 'PARSE'; message: string }
  | { kind: 'EVAL'; message: string }
  | { kind: 'REF'; message: string };

export interface CellResult {
  value: CellValue | null;
  error: CellError | null;
  raw: string;
  isFormula: boolean;
  ast: ASTNode | null;
  /** ids this cell directly references */
  refs: Set<string>;
}

export type CellResultsMap = Map<string, CellResult>;

const EMPTY_CELL: CellResult = {
  value: '',
  error: null,
  raw: '',
  isFormula: false,
  ast: null,
  refs: new Set(),
};

/**
 * Format a cell error for display.
 */
export function formatError(error: CellError): string {
  switch (error.kind) {
    case 'CIRCULAR':
      return '#CIRCULAR';
    case 'PARSE':
      return '#ERROR';
    case 'EVAL':
      // surface specific eval errors like #DIV/0 or #REF if message starts with '#'
      if (error.message.startsWith('#')) return error.message.split(':')[0];
      return '#ERROR';
    case 'REF':
      return '#REF';
  }
}

/**
 * Format the displayed string for a cell.
 */
export function formatCellDisplay(result: CellResult): string {
  if (result.error) return formatError(result.error);
  if (result.value === null || result.value === undefined) return '';
  if (typeof result.value === 'number') {
    if (!Number.isFinite(result.value)) return '#NUM';
    // strip trailing .0 noise but keep precision
    return Number.isInteger(result.value) ? String(result.value) : String(parseFloat(result.value.toFixed(10)));
  }
  if (typeof result.value === 'boolean') return result.value ? 'TRUE' : 'FALSE';
  return result.value;
}

/**
 * Parse a raw cell input into a partially-built CellResult (no value yet, no error from eval).
 * Numeric and text values are evaluated immediately; formulas just have their AST + refs collected.
 */
function buildCell(raw: string): CellResult {
  if (raw === '' || raw === undefined || raw === null) {
    return { ...EMPTY_CELL };
  }
  if (raw.startsWith('=')) {
    try {
      const ast = parseFormula(raw);
      const refs = collectRefs(ast);
      return { value: null, error: null, raw, isFormula: true, ast, refs };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        value: null,
        error: { kind: 'PARSE', message: msg },
        raw,
        isFormula: true,
        ast: null,
        refs: new Set(),
      };
    }
  }
  // numeric literal?
  const trimmed = raw.trim();
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
    return { value: Number(trimmed), error: null, raw, isFormula: false, ast: null, refs: new Set() };
  }
  return { value: raw, error: null, raw, isFormula: false, ast: null, refs: new Set() };
}

/**
 * Spreadsheet engine.
 *
 * Maintains raw inputs, parsed cells, and computed values. Tracks a reverse
 * dependency map (id → set of cells that reference it) so that updating one
 * cell only recomputes its transitive dependents. Detects circular references
 * via Tarjan-style DFS over the strongly-connected subgraph of the affected set.
 */
export class Spreadsheet {
  private cells: Map<string, CellResult> = new Map();
  /** for each id, the set of cell ids that reference it (id is referenced by ...) */
  private dependents: Map<string, Set<string>> = new Map();

  /** Get the cell result; empty cells return a default empty result. */
  getCell(id: string): CellResult {
    return this.cells.get(id) ?? EMPTY_CELL;
  }

  /** Get raw input for a cell. */
  getRaw(id: string): string {
    return this.cells.get(id)?.raw ?? '';
  }

  /** Set a cell's raw value, returning the set of cell ids whose results changed. */
  setCell(id: string, raw: string): Set<string> {
    const previous = this.cells.get(id);

    // Remove old reverse-dependency edges
    if (previous) {
      for (const ref of previous.refs) {
        this.dependents.get(ref)?.delete(id);
      }
    }

    if (raw === '') {
      this.cells.delete(id);
    } else {
      const built = buildCell(raw);
      this.cells.set(id, built);
      // Add new reverse-dependency edges
      for (const ref of built.refs) {
        let set = this.dependents.get(ref);
        if (!set) {
          set = new Set();
          this.dependents.set(ref, set);
        }
        set.add(id);
      }
    }

    // Compute the set of cells that may be affected: this cell + all transitive dependents
    const affected = this.collectTransitiveDependents(id);
    affected.add(id);

    // Recalculate just those cells (in topological order; circulars get #CIRCULAR)
    this.recalculate(affected);

    return affected;
  }

  /**
   * Replace all cells with the given raw values. Used for undo/redo restoration.
   */
  loadFromRaw(rawMap: Record<string, string>): void {
    this.cells = new Map();
    this.dependents = new Map();
    for (const [id, raw] of Object.entries(rawMap)) {
      if (raw === '' || raw === undefined) continue;
      const built = buildCell(raw);
      this.cells.set(id, built);
      for (const ref of built.refs) {
        let set = this.dependents.get(ref);
        if (!set) {
          set = new Set();
          this.dependents.set(ref, set);
        }
        set.add(id);
      }
    }
    // recompute everything
    const all = new Set<string>(this.cells.keys());
    this.recalculate(all);
  }

  /** Return the raw inputs as a plain object (snapshot). */
  snapshotRaw(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [id, cell] of this.cells) {
      out[id] = cell.raw;
    }
    return out;
  }

  /** Return all cells (read-only snapshot). */
  allCells(): CellResultsMap {
    return this.cells;
  }

  private collectTransitiveDependents(id: string): Set<string> {
    const result = new Set<string>();
    const stack = [id];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      const deps = this.dependents.get(cur);
      if (!deps) continue;
      for (const d of deps) {
        if (!result.has(d)) {
          result.add(d);
          stack.push(d);
        }
      }
    }
    return result;
  }

  /**
   * Recalculate the given set of cells in correct topological order.
   * Cells participating in a cycle get a #CIRCULAR error.
   *
   * Algorithm:
   *   1. Build subgraph restricted to affected ids using forward refs.
   *   2. Run Tarjan SCC. Any SCC with size > 1, or a self-loop, is circular.
   *   3. Mark all members of such SCCs as #CIRCULAR.
   *   4. Topologically order remaining cells and evaluate each.
   */
  private recalculate(affected: Set<string>): void {
    // Build forward-edge map within affected: id → ids it depends on (refs that are also in affected or globally)
    // For SCC detection we only need edges between affected nodes; but to detect a cycle that *involves* a cell
    // outside the affected set we'd need the full graph. However: a cycle by definition is closed, so all
    // members of the cycle reach each other. If any cell in a cycle is being recomputed, all members of that
    // cycle are reachable via dependents from the changed cell ⇒ they're all in `affected`. So restricting
    // SCC to `affected` is correct.

    const ids = Array.from(affected);
    const idSet = affected;

    // Tarjan's SCC algorithm, iterative to avoid stack overflow on large grids
    const indices = new Map<string, number>();
    const lowlinks = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const sccs: string[][] = [];
    let index = 0;

    type Frame = { id: string; iter: Iterator<string>; childInProgress: string | null };
    const callStack: Frame[] = [];

    const strongConnect = (startId: string) => {
      indices.set(startId, index);
      lowlinks.set(startId, index);
      index++;
      stack.push(startId);
      onStack.add(startId);
      const cell = this.cells.get(startId);
      const refsIter = cell ? cell.refs[Symbol.iterator]() : ([] as string[])[Symbol.iterator]();
      callStack.push({ id: startId, iter: refsIter, childInProgress: null });

      while (callStack.length > 0) {
        const frame = callStack[callStack.length - 1];

        if (frame.childInProgress !== null) {
          const child = frame.childInProgress;
          const lw = Math.min(lowlinks.get(frame.id)!, lowlinks.get(child)!);
          lowlinks.set(frame.id, lw);
          frame.childInProgress = null;
        }

        let advanced = false;
        let next: IteratorResult<string>;
        while (!(next = frame.iter.next()).done) {
          const w = next.value;
          if (!idSet.has(w)) continue; // edges leaving the affected set don't matter for SCC inside
          if (!indices.has(w)) {
            // recurse: simulate by pushing a new frame
            indices.set(w, index);
            lowlinks.set(w, index);
            index++;
            stack.push(w);
            onStack.add(w);
            const wCell = this.cells.get(w);
            const wIter = wCell ? wCell.refs[Symbol.iterator]() : ([] as string[])[Symbol.iterator]();
            frame.childInProgress = w;
            callStack.push({ id: w, iter: wIter, childInProgress: null });
            advanced = true;
            break;
          } else if (onStack.has(w)) {
            const lw = Math.min(lowlinks.get(frame.id)!, indices.get(w)!);
            lowlinks.set(frame.id, lw);
          }
        }

        if (advanced) continue;

        // Done iterating this frame — check if root of SCC
        if (lowlinks.get(frame.id) === indices.get(frame.id)) {
          const scc: string[] = [];
          while (true) {
            const w = stack.pop()!;
            onStack.delete(w);
            scc.push(w);
            if (w === frame.id) break;
          }
          sccs.push(scc);
        }
        callStack.pop();
      }
    };

    for (const id of ids) {
      if (!indices.has(id)) strongConnect(id);
    }

    // Determine which cells are in cycles
    const cyclicCells = new Set<string>();
    for (const scc of sccs) {
      if (scc.length > 1) {
        for (const id of scc) cyclicCells.add(id);
      } else {
        // size 1: self-loop?
        const id = scc[0];
        const cell = this.cells.get(id);
        if (cell && cell.refs.has(id)) cyclicCells.add(id);
      }
    }

    // sccs is in reverse topological order (Tarjan emits sinks first). We want to evaluate
    // cells whose dependencies are computed first, so iterate sccs in their natural order
    // (reverse topo), which means: dependencies come later in the array. So we iterate
    // sccs from index 0..N-1 — wait, in Tarjan, the SCCs are emitted in reverse topological
    // order of the DAG of SCCs. That means leaves (no outgoing) come first. For evaluation,
    // we want cells whose dependencies are already evaluated → start from cells with no
    // dependencies → leaves first. Tarjan's output IS leaves-first. Good.

    for (const scc of sccs) {
      for (const id of scc) {
        if (cyclicCells.has(id)) {
          const cell = this.cells.get(id);
          if (cell) {
            this.cells.set(id, { ...cell, value: null, error: { kind: 'CIRCULAR' } });
          }
          continue;
        }
        this.evalCell(id);
      }
    }
  }

  private evalCell(id: string): void {
    const cell = this.cells.get(id);
    if (!cell) return;
    if (!cell.isFormula) {
      // already has value; nothing to recompute
      return;
    }
    if (!cell.ast) {
      // parse error already recorded — keep it
      return;
    }
    try {
      const value = evaluate(cell.ast, {
        getValue: (refId: string) => {
          const r = this.cells.get(refId);
          if (!r) return 0; // empty cell ⇒ 0 in numeric context, '' in string context. Use 0 for arithmetic.
          if (r.error) {
            // propagate as eval error so dependents get #ERROR
            throw new EvalError(`#REF: ${refId}`);
          }
          if (r.value === null || r.value === undefined) return 0;
          return r.value;
        },
      });
      this.cells.set(id, { ...cell, value, error: null });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const error: CellError =
        e instanceof ParseError
          ? { kind: 'PARSE', message: msg }
          : e instanceof EvalError
          ? { kind: 'EVAL', message: msg }
          : { kind: 'EVAL', message: msg };
      this.cells.set(id, { ...cell, value: null, error });
    }
  }
}
