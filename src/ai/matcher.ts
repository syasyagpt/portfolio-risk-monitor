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
  noteId: string;
  /** True only when the on-device model ran and found a confident match. */
  aiMatched: boolean;
  score: number | null;
  /** Why the fallback was used, if it was. */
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

/** Match a question to a curated note, falling back to keywords / the default note. */
export async function matchQuestion(question: string, defaultNoteId: string): Promise<MatchResult> {
  const fallback = (reason: string): MatchResult => ({
    noteId: keywordNote(question, defaultNoteId),
    aiMatched: false,
    score: null,
    fallbackReason: reason,
  });
  try {
    await loadModel();
    const [q] = await embed([question]);
    const best = bestNote(q, (await noteVectors)!);
    if (!best || best.score < MATCH_THRESHOLD) return fallback('No close match from the AI model.');
    return { noteId: best.noteId, aiMatched: true, score: best.score };
  } catch {
    return fallback('The AI model could not load on this device.');
  }
}
