/**
 * Puts the files the app needs at run time into public/, so that the build copies them into dist/:
 * the models from Hugging Face into public/models/, and the ONNX runtime from node_modules into public/ort/.
 * A file that is already there is skipped.
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { requiredOnnxFiles } from "../src/models.ts";

const HUB_URL = "https://huggingface.co";
const PUBLIC_DIR = join(import.meta.dirname, "..", "public");
const ORT_DIST_DIR = join(import.meta.dirname, "..", "node_modules", "onnxruntime-web", "dist");

/** Files in the root of a model repository that the app never reads. */
const IGNORED_ROOT_FILES = new Set(["README.md", ".gitattributes"]);

async function download(url: string, path: string): Promise<void> {
  if (existsSync(path)) return;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}.`);

  await mkdir(dirname(path), { recursive: true });
  // The file gets its real name only when it is complete, so a download that was cut short is not skipped next time.
  await writeFile(`${path}.part`, response.body ?? "");
  await rename(`${path}.part`, path);
}

/** Lists the config and tokenizer files in the root of a model repository. */
async function listRootFiles(repository: string): Promise<string[]> {
  const response = await fetch(`${HUB_URL}/api/models/${repository}/tree/main`);
  if (!response.ok) throw new Error(`Listing ${repository} returned ${response.status}.`);
  const entries: unknown = await response.json();
  if (!Array.isArray(entries)) throw new Error(`Listing ${repository} did not return an array.`);

  return entries
    .filter((entry): entry is { type: "file"; path: string } => entry?.type === "file" && typeof entry.path === "string")
    .map(({ path }) => path)
    .filter((path) => !IGNORED_ROOT_FILES.has(path));
}

async function prepareModels(): Promise<void> {
  for (const { repository, files } of requiredOnnxFiles()) {
    const modelDir = join(PUBLIC_DIR, "models", repository);
    // The root files are small, so a model whose ONNX files are all present is treated as complete.
    const isComplete = files.every((file) => existsSync(join(modelDir, file)));
    const rootFiles = isComplete ? [] : await listRootFiles(repository);

    for (const file of [...rootFiles, ...files]) {
      await download(`${HUB_URL}/${repository}/resolve/main/${file}`, join(modelDir, file));
    }
  }
}

/** Copies every build of the WASM runtime, because Transformers.js picks one of them in the browser. */
async function prepareOnnxRuntime(): Promise<void> {
  const ortDir = join(PUBLIC_DIR, "ort");
  await mkdir(ortDir, { recursive: true });
  for (const file of await readdir(ORT_DIST_DIR)) {
    const isRuntimeFile = /^ort-wasm-simd-threaded(\.asyncify)?\.(mjs|wasm)$/.test(file);
    if (isRuntimeFile && !existsSync(join(ortDir, file))) await copyFile(join(ORT_DIST_DIR, file), join(ortDir, file));
  }
}

await prepareModels();
await prepareOnnxRuntime();
