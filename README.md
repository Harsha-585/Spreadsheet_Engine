# Spreadsheet Engine with Formula Evaluation

A React + TypeScript spreadsheet that supports direct data entry, formula evaluation, automatic dependency propagation, and circular-reference detection — built from scratch with no spreadsheet library.

> Submission for **Infollion — Software Developer Intern (Task 2)**.

## ✨ Features

### Core (per spec)

- **10×10 grid** of editable cells, columns `A–J`, rows `1–10` (`A1`, `B4`, `J10`).
- **Direct entry** of numeric or text values.
- **Formula support** starting with `=`:
  - Arithmetic: `+ − × ÷` with correct precedence
  - Parentheses: `=(C1+D1)/3`
  - Unary minus: `=-A1+B1`
  - Multiple cell references in one expression: `=A1+B2*C3`
- **Automatic dependency propagation** — change `A1` and every transitively dependent cell updates.
- **Circular reference detection** — cycles of any length are caught and shown as `#CIRCULAR` without freezing the UI.
- **Graceful error handling** — malformed formulas show `#ERROR`, divide-by-zero shows `#DIV/0`, bad references show `#REF`. **One bad cell never breaks the rest of the grid.**

### Bonus (all four implemented)

- ✅ **Undo / Redo** — full history stack with keyboard shortcuts (`⌘Z` / `⌘⇧Z` / `Ctrl+Y`).
- ✅ **Dynamic grid size** — add/remove rows and columns from the toolbar (1–200 rows, 1–50 cols). Column labels extend past `Z` to `AA`, `AB`, … automatically.
- ✅ **Optimized recalculation** — only the affected cell and its **transitive dependents** are recomputed, not the entire grid. Implemented with a reverse-dependency map + Tarjan SCC for topological order.
- ✅ **Deployment-ready** — preconfigured for both Vercel (`vercel.json`) and Netlify (`netlify.toml`).

### Quality-of-life extras

- **Formula bar** — shows and edits the raw input for the selected cell.
- **Keyboard navigation** — arrow keys move selection; `Enter` / `Tab` commit; `Esc` cancels; `Delete` clears; printable characters start editing in place.
- **Functions** — `SUM`, `AVG` / `AVERAGE`, `MIN`, `MAX`, `COUNT`, `ABS`, `ROUND`, `IF`.
- **Status bar** — shows the active cell, its formula (if any), and its computed value.
- **Light + dark theme** via `prefers-color-scheme`.

## 🚀 Quick start

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # type-check + production bundle in dist/
npm run preview  # serve the production build locally
npm test         # run engine smoke tests (31 assertions)
```

## 🧪 Try it out

1. `A1` → `5`
2. `B1` → `=A1+3` → shows **8**
3. `C1` → `=B1*2` → shows **16**
4. Change `A1` → `10` → `B1` becomes **13**, `C1` becomes **26** instantly.
5. Now make a cycle: `A2` → `=B2`, `B2` → `=A2` → both show **#CIRCULAR**.
6. Type a malformed formula `=A1+` in `D5` → only `D5` shows **#ERROR**, everything else keeps working.
7. Hit `⌘Z` to undo back through every change.

## 🏗️ Architecture

```
src/
├── engine/
│   ├── utils.ts         # A1 ↔ {row,col} cell-id helpers (handles AA, AB, …)
│   ├── parser.ts        # Tokenizer + recursive-descent parser → AST
│   ├── evaluator.ts     # AST evaluator + built-in functions
│   ├── spreadsheet.ts   # Core engine: cells, dep graph, recalc, SCC cycle detection
│   └── spreadsheet.test.ts  # 31 assertions covering every spec scenario
├── hooks/
│   └── useSpreadsheet.ts  # React hook + undo/redo history reducer
└── components/
    ├── Cell.tsx          # Editable cell (memoised)
    └── Spreadsheet.tsx   # Grid, toolbar, formula bar, status bar
```

### Key design decisions

**Reverse-dependency map.** Every cell stores its forward refs (cells it reads). The engine maintains the inverse: for each id, the set of cells that reference it. On a write, we collect the transitive closure of dependents in O(affected) time and recompute only that set.

**Topological order via Tarjan SCC.** When recomputing the affected set, we run an iterative Tarjan strongly-connected-components pass over the subgraph. SCCs of size > 1 (and self-loops) are exactly the cycles → those cells get `#CIRCULAR`. The remaining cells are evaluated in reverse topological order, so each formula sees already-computed dependencies.

**Why iterative SCC?** A naïve recursive DFS would blow the JS call stack on a 200-row tall dependency chain. The implementation in [`spreadsheet.ts`](./src/engine/spreadsheet.ts) uses an explicit work stack.

**Why a separate AST?** Parsing once and storing the AST means recomputation is just tree-walk evaluation — no re-tokenising, no re-parsing per change. It also makes ref-collection trivial (`collectRefs(ast)`).

**Undo/redo as edit log.** Each `setCell` records `{id, before, after}`. Undo replays `before`, redo replays `after`. O(1) per step, and the engine itself never has to "rewind" — it just gets a normal `setCell` call.

## 📦 Deploying

### Vercel
```bash
npx vercel
```
The included `vercel.json` configures the build command and output directory.

### Netlify
```bash
npx netlify deploy --build --prod
```
The included `netlify.toml` does the same for Netlify.

Both serve the static `dist/` folder; no server runtime is needed.

## 🧰 Tech

- React 19 + TypeScript
- Vite 8 (build tool)
- Zero runtime dependencies beyond React — the parser, evaluator, and dependency graph are hand-rolled.

## 📝 Notes

- The grid is fully responsive: even with hundreds of cells in a chain, only the affected subgraph is touched on each edit. The system **cannot** infinite-loop on any input — cycles are detected before evaluation, malformed formulas fail at parse time, and divide-by-zero is caught at eval time.
- Tested with the exact scenarios from the task PDF; see [`src/engine/spreadsheet.test.ts`](./src/engine/spreadsheet.test.ts).
