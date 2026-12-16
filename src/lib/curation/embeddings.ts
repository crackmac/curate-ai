import { pipeline, env, type FeatureExtractionPipeline } from "@huggingface/transformers";

if (process.env.DATABASE_PATH) {
  env.cacheDir = "/data/models";
}

declare global {
  var __curateExtractPromise: Promise<FeatureExtractionPipeline> | undefined;
}

// One model load per process. The slot lives on `globalThis` so the promise
// is shared however webpack splits the module between route and scheduler
// chunks; a failed load is cleared so the next caller retries it.
async function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!globalThis.__curateExtractPromise) {
    const loading = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
      dtype: "fp32",
    });
    globalThis.__curateExtractPromise = loading;
    loading.catch(() => {
      if (globalThis.__curateExtractPromise === loading) {
        globalThis.__curateExtractPromise = undefined;
      }
    });
  }
  return globalThis.__curateExtractPromise;
}

export async function generateEmbedding(text: string): Promise<Float32Array> {
  const ext = await getExtractor();
  const output = await ext(text, { pooling: "mean", normalize: true });
  const nested = output.tolist() as number[][];
  return new Float32Array(nested[0]);
}

export async function generateEmbeddings(
  texts: string[]
): Promise<Float32Array[]> {
  const ext = await getExtractor();
  const results: Float32Array[] = [];

  for (const text of texts) {
    const output = await ext(text, { pooling: "mean", normalize: true });
    const nested = output.tolist() as number[][];
    results.push(new Float32Array(nested[0]));
  }

  return results;
}

export function embeddingToBuffer(embedding: Float32Array): Buffer {
  return Buffer.from(embedding.buffer);
}

export function bufferToEmbedding(buffer: Buffer): Float32Array {
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
}
