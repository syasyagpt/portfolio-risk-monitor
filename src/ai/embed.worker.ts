/// <reference lib="webworker" />
/**
 * Runs the sentence-embedding model off the main thread. Only text the page sends is
 * embedded; nothing leaves the device except the one-time model download.
 */
import { env, pipeline, type FeatureExtractionPipeline, type ProgressInfo } from '@huggingface/transformers';

export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

env.allowLocalModels = false;

export type WorkerRequest = { type: 'load' } | { type: 'embed'; id: number; texts: string[] };
export type WorkerResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'embeddings'; id: number; vectors: number[][] };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let extractor: Promise<FeatureExtractionPipeline> | null = null;
const files = new Map<string, { loaded: number; total: number }>();

function onProgress(p: ProgressInfo) {
  if (p.status !== 'progress') return;
  files.set(p.file, { loaded: p.loaded, total: p.total });
  let loaded = 0;
  let total = 0;
  files.forEach((f) => {
    loaded += f.loaded;
    total += f.total;
  });
  ctx.postMessage({ type: 'progress', loaded, total } satisfies WorkerResponse);
}

function load() {
  // Typed loosely: the full pipeline() overload union is too large for the compiler.
  const create = pipeline as unknown as (task: string, model: string, options: object) => Promise<FeatureExtractionPipeline>;
  extractor ??= create('feature-extraction', MODEL_ID, {
    dtype: 'q8', // quantized ONNX weights
    device: 'wasm',
    progress_callback: onProgress,
  });
  return extractor;
}

ctx.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
    const fx = await load();
    if (e.data.type === 'load') {
      ctx.postMessage({ type: 'ready' } satisfies WorkerResponse);
      return;
    }
    const out = await fx(e.data.texts, { pooling: 'mean', normalize: true });
    ctx.postMessage({ type: 'embeddings', id: e.data.id, vectors: out.tolist() as number[][] } satisfies WorkerResponse);
  } catch (err) {
    extractor = null;
    ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) } satisfies WorkerResponse);
  }
};
