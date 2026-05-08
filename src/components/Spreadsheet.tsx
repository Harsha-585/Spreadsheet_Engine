import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSpreadsheet } from '../hooks/useSpreadsheet';
import { Cell } from './Cell';
import { colToLetter, coordToId, idToCoord } from '../engine/utils';
import { formatCellDisplay } from '../engine/spreadsheet';

interface SpreadsheetProps {
  initialRows?: number;
  initialCols?: number;
}

export function Spreadsheet({ initialRows = 10, initialCols = 10 }: SpreadsheetProps) {
  const sheet = useSpreadsheet({ initialRows, initialCols });
  const [selected, setSelected] = useState<string>('A1');
  const [editing, setEditing] = useState<string | null>(null);
  const [formulaDraft, setFormulaDraft] = useState<string>('');
  const formulaBarRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Update formula bar when selection changes (and we're not actively editing it)
  useEffect(() => {
    if (editing === null || editing !== '__formulabar__') {
      setFormulaDraft(sheet.getRaw(selected));
    }
  }, [selected, sheet.version, editing, sheet]);

  const handleSelect = useCallback((id: string) => {
    setSelected(id);
    setEditing(null);
  }, []);

  const handleStartEdit = useCallback((id: string) => {
    setSelected(id);
    setEditing(id);
  }, []);

  const moveSelection = useCallback(
    (id: string, direction: 'up' | 'down' | 'left' | 'right') => {
      const coord = idToCoord(id);
      if (!coord) return;
      let { row, col } = coord;
      if (direction === 'up') row = Math.max(0, row - 1);
      if (direction === 'down') row = Math.min(sheet.rows - 1, row + 1);
      if (direction === 'left') col = Math.max(0, col - 1);
      if (direction === 'right') col = Math.min(sheet.cols - 1, col + 1);
      setSelected(coordToId({ row, col }));
    },
    [sheet.rows, sheet.cols],
  );

  const handleCommit = useCallback(
    (id: string, raw: string, move: 'up' | 'down' | 'left' | 'right' | null) => {
      sheet.setCell(id, raw);
      setEditing(null);
      if (move) moveSelection(id, move);
    },
    [sheet, moveSelection],
  );

  const handleCancel = useCallback(() => {
    setEditing(null);
  }, []);

  // Global keyboard navigation (when not editing a cell)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      // ignore if focus is in an input that isn't part of this spreadsheet's cells
      const target = e.target as HTMLElement | null;
      const inFormulaBar = target === formulaBarRef.current;

      if (e.key === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        e.preventDefault();
        sheet.undo();
        return;
      }
      if (((e.key === 'z' && e.shiftKey) || e.key === 'y') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        sheet.redo();
        return;
      }

      if (inFormulaBar) return;

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveSelection(selected, 'up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveSelection(selected, 'down');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveSelection(selected, 'left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveSelection(selected, 'right');
      } else if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault();
        handleStartEdit(selected);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        sheet.setCell(selected, '');
      } else if (
        // start editing on printable character
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        sheet.setCell(selected, '');
        setEditing(selected);
        // seed the input by deferring; the cell input syncs from rawValue, so we set it first
        setTimeout(() => {
          // simulate typed character — find input and set value
          const input = containerRef.current?.querySelector<HTMLInputElement>('.cell--editing .cell__input');
          if (input) {
            input.value = e.key;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            // place cursor at end
            input.setSelectionRange(input.value.length, input.value.length);
          }
        }, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, selected, moveSelection, handleStartEdit, sheet]);

  const handleFormulaBarCommit = useCallback(() => {
    sheet.setCell(selected, formulaDraft);
    setEditing(null);
  }, [sheet, selected, formulaDraft]);

  const handleFormulaBarKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleFormulaBarCommit();
      moveSelection(selected, 'down');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setFormulaDraft(sheet.getRaw(selected));
      setEditing(null);
    }
  };

  const handleResize = (rowsDelta: number, colsDelta: number) => {
    const newRows = Math.max(1, Math.min(200, sheet.rows + rowsDelta));
    const newCols = Math.max(1, Math.min(50, sheet.cols + colsDelta));
    sheet.resize(newRows, newCols);
  };

  const selectedCell = sheet.getCell(selected);
  const selectedDisplay = formatCellDisplay(selectedCell);

  // Build grid using CSS grid
  const gridStyle = useMemo<React.CSSProperties>(
    () => ({
      gridTemplateColumns: `48px repeat(${sheet.cols}, minmax(96px, 1fr))`,
      gridTemplateRows: `28px repeat(${sheet.rows}, 28px)`,
    }),
    [sheet.rows, sheet.cols],
  );

  return (
    <div className="spreadsheet" ref={containerRef}>
      <div className="toolbar">
        <button
          type="button"
          className="toolbar__btn"
          onClick={() => sheet.undo()}
          disabled={!sheet.canUndo}
          title="Undo (⌘Z / Ctrl+Z)"
        >
          ↶ Undo
        </button>
        <button
          type="button"
          className="toolbar__btn"
          onClick={() => sheet.redo()}
          disabled={!sheet.canRedo}
          title="Redo (⌘⇧Z / Ctrl+Y)"
        >
          ↷ Redo
        </button>
        <span className="toolbar__sep" />
        <span className="toolbar__label">Grid:</span>
        <div className="toolbar__group">
          <button type="button" className="toolbar__btn" onClick={() => handleResize(-1, 0)} title="Remove row">
            − Row
          </button>
          <button type="button" className="toolbar__btn" onClick={() => handleResize(1, 0)} title="Add row">
            + Row
          </button>
          <button type="button" className="toolbar__btn" onClick={() => handleResize(0, -1)} title="Remove column">
            − Col
          </button>
          <button type="button" className="toolbar__btn" onClick={() => handleResize(0, 1)} title="Add column">
            + Col
          </button>
        </div>
        <span className="toolbar__sep" />
        <span className="toolbar__dim">
          {sheet.rows}×{sheet.cols}
        </span>
        <span className="toolbar__sep" />
        <button
          type="button"
          className="toolbar__btn toolbar__btn--danger"
          onClick={() => {
            if (confirm('Clear all cells?')) sheet.reset();
          }}
        >
          Clear
        </button>
      </div>

      <div className="formula-bar">
        <div className="formula-bar__addr">{selected}</div>
        <div className="formula-bar__divider">ƒₓ</div>
        <input
          ref={formulaBarRef}
          className="formula-bar__input"
          value={formulaDraft}
          placeholder='Enter a value or formula (e.g. =A1+B1)'
          onChange={(e) => setFormulaDraft(e.target.value)}
          onKeyDown={handleFormulaBarKey}
          onBlur={handleFormulaBarCommit}
        />
      </div>

      <div className="grid-wrapper">
        <div className="grid" style={gridStyle}>
          {/* corner */}
          <div className="header header--corner" />
          {/* column headers */}
          {Array.from({ length: sheet.cols }, (_, c) => (
            <div key={`col-${c}`} className="header header--col">
              {colToLetter(c)}
            </div>
          ))}
          {/* rows */}
          {Array.from({ length: sheet.rows }, (_, r) => (
            <RowGroup
              key={`row-${r}`}
              row={r}
              cols={sheet.cols}
              selected={selected}
              editing={editing}
              version={sheet.version}
              getCell={sheet.getCell}
              getRaw={sheet.getRaw}
              onSelect={handleSelect}
              onStartEdit={handleStartEdit}
              onCommit={handleCommit}
              onCancel={handleCancel}
            />
          ))}
        </div>
      </div>

      <div className="status-bar">
        <span>
          <strong>{selected}</strong>
          {selectedCell.isFormula && selectedCell.raw ? <> · formula: <code>{selectedCell.raw}</code></> : null}
          {selectedCell.error ? (
            <> · <span className="status-bar__err">{selectedDisplay}</span></>
          ) : selectedCell.isFormula ? (
            <> · = <strong>{selectedDisplay}</strong></>
          ) : null}
        </span>
        <span className="status-bar__hint">
          Click to select · Double-click or Enter to edit · ⌘Z undo · ⌘⇧Z redo
        </span>
      </div>
    </div>
  );
}

interface RowGroupProps {
  row: number;
  cols: number;
  selected: string;
  editing: string | null;
  version: number;
  getCell: ReturnType<typeof useSpreadsheet>['getCell'];
  getRaw: ReturnType<typeof useSpreadsheet>['getRaw'];
  onSelect: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommit: (id: string, raw: string, move: 'up' | 'down' | 'left' | 'right' | null) => void;
  onCancel: () => void;
}

function RowGroup({
  row,
  cols,
  selected,
  editing,
  version,
  getCell,
  getRaw,
  onSelect,
  onStartEdit,
  onCommit,
  onCancel,
}: RowGroupProps) {
  // touch version so the row updates when engine state changes
  void version;
  return (
    <>
      <div className="header header--row">{row + 1}</div>
      {Array.from({ length: cols }, (_, c) => {
        const id = coordToId({ row, col: c });
        return (
          <Cell
            key={id}
            id={id}
            result={getCell(id)}
            rawValue={getRaw(id)}
            isSelected={selected === id}
            isEditing={editing === id}
            onSelect={onSelect}
            onStartEdit={onStartEdit}
            onCommit={onCommit}
            onCancel={onCancel}
          />
        );
      })}
    </>
  );
}
