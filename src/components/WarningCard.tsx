import type { Warning } from '../lib/warnings';

/** Short warning: what triggered it, why it matters, one next step. */
export function WarningCard({ warning, onNext }: { warning: Warning; onNext: (w: Warning) => void }) {
  const id = `warn-${warning.kind}`;
  return (
    <section className="warning" aria-labelledby={id}>
      <span className="warning__icon" aria-hidden="true">!</span>
      <div className="warning__body">
        <h2 id={id} className="warning__title tabular">{warning.title}</h2>
        <p className="warning__trigger">{warning.trigger}</p>
        <p className="warning__why">
          <span className="warning__label">Why this matters: </span>
          {warning.why}{' '}
          <a href={warning.source.url} target="_blank" rel="noreferrer" className="warning__source">
            Source: {warning.source.publisher}
          </a>
        </p>
        <button type="button" className="warning__next" onClick={() => onNext(warning)}>
          {warning.next.label} <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
