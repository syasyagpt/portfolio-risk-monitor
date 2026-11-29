import { useEffect, useRef } from 'react';
import type { Undo } from '../state/usePortfolio';

/** "Deleted X · Undo" for 10 seconds. */
export function Toast({ undo, onClose }: { undo: NonNullable<Undo>; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const t = setTimeout(() => close.current(), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  return (
    <div className="toast" role="status">
      <span>{undo.message}</span>
      <button
        type="button"
        className="toast__action"
        onClick={() => {
          undo.undo();
          onClose();
        }}
      >
        Undo
      </button>
      <button type="button" className="toast__close" aria-label="Dismiss" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
