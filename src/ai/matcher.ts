/**
 * Lazy client for the embedding worker. The model is only downloaded when the visitor asks
 * a question. Every failure resolves to the keyword/source-note fallback.
 */
import type { WorkerRequest, WorkerResponse } from './embed.worker';
import { bestNote, embeddingTexts, keywordNote, MATCH_THRESHOLD } from '../lib/notes';

export type ModelState =
  | { status: 'idle' }
  | { status: 'loading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed'; message: string };

export interface MatchResult {
  /** The matched note, or null when no reviewed note fits the question. */
  noteId: string | null;
  /** How the note was chosen: the on-device model, keyword fallback, or nothing relevant. */
  method: 'ai' | 'keywords' | 'none';
  score: number | null;
  /** Why the model was not used, if it was not. */
  fallbackReason?: string;
}

type Listener = (s: ModelState) => void;

let worker: Worker | null = null;
let state: ModelState = { status: 'idle' };
const listeners = new Set<Listener>();
let readyPromise: Promise<void> | null = null;
let noteVectors: Promise<{ noteId: string; vector: number[] }[]> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: number[][]) => void; reject: (e: Error) => void }>();

function setState(s: ModelState) {
  state = s;
  listeners.forEach((l) => l(s));
}

export function subscribeModel(l: Listener): () => void {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const m = e.data;
    if (m.type === 'progress') setState({ status: 'loading', loaded: m.loaded, total: m.total });
    else if (m.type === 'embeddings') {
      pending.get(m.id)?.resolve(m.vectors);
      pending.delete(m.id);
    } else if (m.type === 'error') {
      pending.forEach((p) => p.reject(new Error(m.message)));
      pending.clear();
    }
  };
  worker.onerror = (e) => {
    const err = new Error(e.message || 'The model worker stopped.');
    pending.forEach((p) => p.reject(err));
    pending.clear();
    setState({ status: 'failed', message: err.message });
    readyPromise = null;
  };
  return worker;
}

function embed(texts: string[]): Promise<number[][]> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'embed', id, texts } satisfies WorkerRequest);
  });
}

/** Download (once) and warm up the model, then embed the curated notes. */
export function loadModel(): Promise<void> {
  if (readyPromise) return readyPromise;
  setState({ status: 'loading', loaded: 0, total: 0 });
  readyPromise = (async () => {
    const texts = embeddingTexts();
    const vectors = await embed(texts.map((t) => t.text));
    noteVectors = Promise.resolve(texts.map((t, i) => ({ noteId: t.noteId, vector: vectors[i] })));
    setState({ status: 'ready' });
  })().catch((err: unknown) => {
    readyPromise = null;
    noteVectors = null;
    worker?.terminate();
    worker = null;
    setState({ status: 'failed', message: err instanceof Error ? err.message : String(err) });
    throw err;
  });
  return readyPromise;
}

/** Match a question to a reviewed note; keyword fallback only when the model cannot run. */
export async function matchQuestion(question: string): Promise<MatchResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && state.status !== 'ready') {
    const id = keywordNote(question);
    return { noteId: id, method: id ? 'keywords' : 'none', score: null, fallbackReason: 'You appear to be offline, so the AI model was not downloaded.' };
  }
  try {
    await loadModel();
    const [q] = await embed([question]);
    const best = bestNote(q, (await noteVectors)!);
    if (!best || best.score < MATCH_THRESHOLD) return { noteId: null, method: 'none', score: best?.score ?? null };
    return { noteId: best.noteId, method: 'ai', score: best.score };
  } catch {
    const id = keywordNote(question);
    return { noteId: id, method: id ? 'keywords' : 'none', score: null, fallbackReason: 'The AI model could not load (offline or unsupported).' };
  }
}
