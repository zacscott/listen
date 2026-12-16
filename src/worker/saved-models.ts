import { env } from "@huggingface/transformers";

/**
 * Tells whether the browser already holds the weights of a model, from an earlier visit.
 * Transformers.js keeps every file it loads in Cache Storage, under the URL it loaded the file from.
 */
export async function isModelSaved(modelId: string): Promise<boolean> {
  // An insecure page has no Cache Storage.
  if (typeof caches === "undefined") return false;
  const cache = await caches.open(env.cacheKey);
  const requests = await cache.keys();
  return requests.some(({ url }) => url.includes(`/${modelId}/onnx/`));
}
