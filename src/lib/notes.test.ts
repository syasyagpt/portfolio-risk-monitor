import { describe, expect, it } from 'vitest';
import { bestNote, DEFAULT_NOTE, embeddingTexts, keywordNote, MATCH_THRESHOLD, noteById, NOTES, SOURCES } from './notes';

describe('curated source notes', () => {
  it('uses SC for diversification, FINRA for concentration, CFA for volatility', () => {
    expect(noteById('diversification').source).toBe(SOURCES.sc);
    expect(noteById('concentration-risk').source).toBe(SOURCES.finra);
    expect(noteById('volatility').source).toBe(SOURCES.cfa);
    for (const n of NOTES) expect(n.source.url).toMatch(/^https:\/\//);
  });

  it('keeps answers short and free of advice', () => {
    for (const n of NOTES) {
      expect(n.answer.length).toBeLessThan(300);
      expect(n.answer).not.toMatch(/\b(buy|sell|you should)\b/i);
    }
  });

  it('every warning kind has a default note', () => {
    for (const id of Object.values(DEFAULT_NOTE)) expect(noteById(id)).toBeDefined();
  });

  it('embeds each note answer and its example questions', () => {
    const texts = embeddingTexts();
    expect(texts.length).toBe(NOTES.reduce((s, n) => s + 1 + n.examples.length, 0));
  });
});

describe('matching', () => {
  it('picks the note with the most similar vector', () => {
    const vectors = [
      { noteId: 'a', vector: [1, 0, 0] },
      { noteId: 'b', vector: [0, 1, 0] },
      { noteId: 'b', vector: [0.6, 0.8, 0] },
    ];
    expect(bestNote([0.8, 0.6, 0], vectors)).toEqual({ noteId: 'b', score: 0.96 });
    expect(MATCH_THRESHOLD).toBeGreaterThan(0);
  });

  it('keyword fallback finds a related note, else the warning default', () => {
    expect(keywordNote('How do I diversify and spread money?', 'concentration-risk')).toBe('diversification');
    expect(keywordNote('what does standard deviation mean', 'concentration-risk')).toBe('volatility');
    expect(keywordNote('qwerty', 'concentration-risk')).toBe('concentration-risk');
  });
});
