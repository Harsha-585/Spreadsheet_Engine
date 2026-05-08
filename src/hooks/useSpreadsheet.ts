import { useCallback, useMemo, useReducer, useRef } from 'react';
import { Spreadsheet, type CellResult } from '../engine/spreadsheet';

interface HistoryEntry {
  id: string;
  before: string;
  after: string;
}

interface State {
  /** monotonic version that increments on every change so React re-renders */
  version: number;
  past: HistoryEntry[];
  future: HistoryEntry[];
  rows: number;
  cols: number;
}

type Action =
  | { type: 'set'; id: string; before: string; after: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'resize'; rows: number; cols: number }
  | { type: 'reset' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'set':
      if (action.before === action.after) return state;
      return {
        ...state,
        version: state.version + 1,
        past: [...state.past, { id: action.id, before: action.before, after: action.after }],
        future: [],
      };
    case 'undo': {
      if (state.past.length === 0) return state;
      const last = state.past[state.past.length - 1];
      return {
        ...state,
        version: state.version + 1,
        past: state.past.slice(0, -1),
        future: [last, ...state.future],
      };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        version: state.version + 1,
        past: [...state.past, next],
        future: state.future.slice(1),
      };
    }
    case 'resize':
      return {
        ...state,
        version: state.version + 1,
        rows: action.rows,
        cols: action.cols,
      };
    case 'reset':
      return { version: state.version + 1, past: [], future: [], rows: state.rows, cols: state.cols };
  }
}

export interface UseSpreadsheetOptions {
  initialRows?: number;
  initialCols?: number;
}

export interface UseSpreadsheet {
  rows: number;
  cols: number;
  getCell: (id: string) => CellResult;
  getRaw: (id: string) => string;
  setCell: (id: string, raw: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  resize: (rows: number, cols: number) => void;
  reset: () => void;
  /** version number — change triggers re-render */
  version: number;
}

export function useSpreadsheet(options: UseSpreadsheetOptions = {}): UseSpreadsheet {
  const { initialRows = 10, initialCols = 10 } = options;

  const engineRef = useRef<Spreadsheet | null>(null);
  if (engineRef.current === null) {
    engineRef.current = new Spreadsheet();
  }
  const engine = engineRef.current;

  const [state, dispatch] = useReducer(reducer, {
    version: 0,
    past: [],
    future: [],
    rows: initialRows,
    cols: initialCols,
  });

  const setCell = useCallback(
    (id: string, raw: string) => {
      const before = engine.getRaw(id);
      if (before === raw) return;
      engine.setCell(id, raw);
      dispatch({ type: 'set', id, before, after: raw });
    },
    [engine],
  );

  // Apply undo/redo to the engine when state.past/future change.
  // We use a ref to know what was just popped/pushed.
  const lastAppliedHistoryLengthRef = useRef(0);
  // After each render where past length changed, sync engine. Simpler: do it inline.

  const undo = useCallback(() => {
    if (state.past.length === 0) return;
    const last = state.past[state.past.length - 1];
    engine.setCell(last.id, last.before);
    dispatch({ type: 'undo' });
  }, [engine, state.past]);

  const redo = useCallback(() => {
    if (state.future.length === 0) return;
    const next = state.future[0];
    engine.setCell(next.id, next.after);
    dispatch({ type: 'redo' });
  }, [engine, state.future]);

  const resize = useCallback((rows: number, cols: number) => {
    dispatch({ type: 'resize', rows, cols });
  }, []);

  const reset = useCallback(() => {
    // clear all cells in the engine
    const snap = engine.snapshotRaw();
    for (const id of Object.keys(snap)) {
      engine.setCell(id, '');
    }
    dispatch({ type: 'reset' });
  }, [engine]);

  // suppress unused-warning
  void lastAppliedHistoryLengthRef;

  const api = useMemo<UseSpreadsheet>(
    () => ({
      rows: state.rows,
      cols: state.cols,
      getCell: (id) => engine.getCell(id),
      getRaw: (id) => engine.getRaw(id),
      setCell,
      undo,
      redo,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      resize,
      reset,
      version: state.version,
    }),
    [engine, setCell, undo, redo, resize, reset, state.past.length, state.future.length, state.version, state.rows, state.cols],
  );

  return api;
}
