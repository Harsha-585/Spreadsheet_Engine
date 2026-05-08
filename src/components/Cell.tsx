import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CellResult } from '../engine/spreadsheet';
import { formatCellDisplay } from '../engine/spreadsheet';

interface CellProps {
  id: string;
  result: CellResult;
  rawValue: string;
  isSelected: boolean;
  isEditing: boolean;
  onSelect: (id: string) => void;
  onStartEdit: (id: string, initial?: string) => void;
  onCommit: (id: string, raw: string, move: 'down' | 'right' | 'up' | 'left' | null) => void;
  onCancel: () => void;
}

function CellInner({
  id,
  result,
  rawValue,
  isSelected,
  isEditing,
  onSelect,
  onStartEdit,
  onCommit,
  onCancel,
}: CellProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState(rawValue);

  useLayoutEffect(() => {
    if (isEditing) {
      setDraft(rawValue);
    }
  }, [isEditing, rawValue]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const display = formatCellDisplay(result);
  const hasError = result.error !== null;
  const isFormula = result.isFormula;
  const isNumeric = typeof result.value === 'number';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommit(id, draft, e.shiftKey ? 'up' : 'down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onCommit(id, draft, e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div
      className={[
        'cell',
        isSelected ? 'cell--selected' : '',
        isEditing ? 'cell--editing' : '',
        hasError ? 'cell--error' : '',
        isNumeric ? 'cell--numeric' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onMouseDown={(e) => {
        if (!isEditing) {
          e.preventDefault();
          onSelect(id);
        }
      }}
      onDoubleClick={() => onStartEdit(id)}
      title={hasError ? result.error?.kind === 'PARSE' || result.error?.kind === 'EVAL' ? result.error.message : '' : isFormula ? rawValue : ''}
    >
      {isEditing ? (
        <input
          ref={inputRef}
          className="cell__input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => onCommit(id, draft, null)}
        />
      ) : (
        <span className="cell__display">{display}</span>
      )}
    </div>
  );
}

export const Cell = memo(CellInner, (prev, next) => {
  return (
    prev.result === next.result &&
    prev.rawValue === next.rawValue &&
    prev.isSelected === next.isSelected &&
    prev.isEditing === next.isEditing &&
    prev.onCommit === next.onCommit &&
    prev.onSelect === next.onSelect &&
    prev.onStartEdit === next.onStartEdit &&
    prev.onCancel === next.onCancel
  );
});
