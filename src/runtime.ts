import { env } from "@huggingface/transformers";

let isConfigured = false;

/**
 * Points Transformers.js at the files that ship with the app, so the app requests nothing from another site.
 * `basePath` is the URL path of the folder that holds models/ and ort/, for example "/" or "/listen/".
 *
 * Transformers.js stores model files and the ONNX runtime in the browser's Cache Storage after the first load.
 */
export function configureRuntime(basePath: string): void {
  if (isConfigured) return;
  isConfigured = true;

  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  // This must stay a path. When it is a full URL, Transformers.js skips its check for which files a model has,
  // and then loads the transcription model without its audio preprocessor.
  env.localModelPath = `${basePath}models/`;

  // Transformers.js picks the ONNX runtime build that suits the browser and points it at a CDN.
  // We keep the file names it picked and load them from ort/.
  const wasm = env.backends.onnx.wasm;
  const cdnPaths = wasm?.wasmPaths;
  if (!wasm || typeof cdnPaths !== "object" || !cdnPaths.mjs || !cdnPaths.wasm) {
    throw new Error("Transformers.js did not set the default paths of the ONNX runtime.");
  }
  const ortUrl = new URL(`${basePath}ort/`, self.location.origin).href;
  const fileName = (url: string | URL): string => String(url).slice(String(url).lastIndexOf("/") + 1);
  wasm.wasmPaths = {
    mjs: `${ortUrl}${fileName(cdnPaths.mjs)}`,
    wasm: `${ortUrl}${fileName(cdnPaths.wasm)}`,
  };
}
