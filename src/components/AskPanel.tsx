import { useEffect, useRef, useState, type FormEvent } from 'react';
import { matchQuestion, subscribeModel, type MatchResult, type ModelState } from '../ai/matcher';
import { noteById } from '../lib/notes';
import type { WarningKind } from '../lib/warnings';

const SUGGESTIONS: Record<WarningKind | 'none', string[]> = {
  concentration: ['Why does one big holding matter?', 'Is 40% a rule?', 'How do I spread my risk?'],
  volatility: ['What does volatility mean?', 'Why do daily swings matter?'],
  drawdown: ['Why did my returns fall?', 'Can I avoid risk?'],
  none: ['What is concentration risk?', 'What is diversification?', 'What does volatility mean?'],
};

interface Props {
  kind: WarningKind | null;
  focusNow?: number;
  onReview: () => void;
  onTryDrop: () => void;
}

/**
 * Optional "Ask AI": a small on-device model matches the question to one of the reviewed
 * notes. It never writes text or figures; it only chooses a note (or none).
 */
export function AskPanel({ kind, focusNow, onReview, onTryDrop }: Props) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState<ModelState>({ status: 'idle' });
  const inputRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => subscribeModel(setModel), []);
  useEffect(() => {
    if (!focusNow) return;
    sectionRef.current?.scrollIntoView({ block: 'start' });
    inputRef.current?.focus({ preventScroll: true });
  }, [focusNow]);

  async function ask(q: string) {
    const text = q.trim().slice(0, 200);
    if (!text) return inputRef.current?.focus();
    setQuestion(text);
    setAsked(text);
    setBusy(true);
    setResult(null);
    setResult(await matchQuestion(text));
    setBusy(false);
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };
  const note = result?.noteId ? noteById(result.noteId) : null;
  const pct = model.status === 'loading' && model.total > 0 ? Math.round((model.loaded / model.total) * 100) : null;

  return (
    <section ref={sectionRef} className="card ask" aria-labelledby="ask-title" id="ask">
      <h2 id="ask-title" className="card__title">Ask AI <span className="muted">(optional)</span></h2>
      <p className="card__sub">
        Ask in your own words. A small AI model on this device picks the closest reviewed note from SC Malaysia, FINRA or the CFA Institute. It does not write answers or
        figures.
      </p>
      <form className="ask__form" onSubmit={onSubmit}>
        <label htmlFor="ask-input" className="visually-hidden">Your question</label>
        <input id="ask-input" ref={inputRef} value={question} maxLength={200} autoComplete="off" placeholder="e.g. Why does one big holding matter?" onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className="button button--primary button--small" disabled={busy}>{busy ? 'Matching…' : 'Ask'}</button>
      </form>
      <div className="chips" role="group" aria-label="Suggested questions">
        {SUGGESTIONS[kind ?? 'none'].map((s) => (
          <button key={s} type="button" className="chip-button" disabled={busy} onClick={() => void ask(s)}>{s}</button>
        ))}
      </div>

      {model.status === 'idle' && <p className="note">First use downloads the model and its runtime (about 45 MB, once). Your question and portfolio stay on this device.</p>}
      {model.status === 'loading' && (
        <div className="progress" role="status" aria-live="polite">
          <span>Loading the on-device model{pct !== null ? ` · ${pct}%` : '…'} You can keep using the app.</span>
          <progress max={100} value={pct ?? undefined} aria-label="AI model download progress" />
        </div>
      )}

      {result && (
        <article className="answer" aria-live="polite">
          <p className="answer__meta">
            <span className={result.method === 'ai' ? 'chip chip--ai' : 'chip'}>
              {result.method === 'ai' ? 'AI-matched note' : result.method === 'keywords' ? 'Source note (keyword match)' : 'No relevant note found'}
            </span>
            <span className="muted"> for “{asked}”</span>
          </p>
          {note ? (
            <>
              <h3 className="answer__title">{note.title}</h3>
              <p>{note.answer}</p>
              <p className="answer__source">
                Source: <a href={note.source.url} target="_blank" rel="noreferrer">{note.source.publisher}, {note.source.title}</a>
                <span className="muted"> · {note.source.locator}</span>
              </p>
            </>
          ) : (
            <p>None of the reviewed notes fits this question. Try asking about concentration, diversification, investment risk or volatility.</p>
          )}
          {result.fallbackReason && <p className="note">{result.fallbackReason}</p>}
          <div className="toolbar toolbar--tight">
            <button type="button" className="button button--small button--secondary" onClick={onTryDrop}>Try a price drop</button>
            <button type="button" className="button button--small button--secondary" onClick={onReview}>Review holdings</button>
          </div>
        </article>
      )}
    </section>
  );
}
