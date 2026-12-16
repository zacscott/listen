import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const PORT = 9246;

/**
 * The ONNX runtime refers to its WASM file, so Vite copies that file into dist/assets/.
 * The app loads the runtime from dist/ort/ (see src/worker/runtime.ts), so the copy is 27 MB that nothing requests.
 */
function dropBundledOnnxRuntime(): Plugin {
  return {
    name: "drop-bundled-onnx-runtime",
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (/ort-wasm.*\.wasm$/.test(fileName)) delete bundle[fileName];
      }
    },
  };
}

const SERVICE_WORKER_FILE = "service-worker.js";

/** Folders in dist/ that the service worker does not keep. Transformers.js keeps what it loads from them. */
const NOT_PRECACHED = /^(models|ort)\//;

/**
 * Gives the built service worker the list of files to keep for offline use, and a version made from their contents.
 * A build that changes any of the files changes the service worker, which is how the browser learns of the update.
 */
function injectPrecacheList(): Plugin {
  let outDir = "dist";
  return {
    name: "inject-precache-list",
    apply: "build",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    async closeBundle() {
      const files = (await readdir(outDir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(outDir.length + 1).replaceAll("\\", "/"))
        .filter((file) => file !== SERVICE_WORKER_FILE && !NOT_PRECACHED.test(file))
        .sort();

      const hash = createHash("sha256");
      for (const file of files) hash.update(file).update(await readFile(join(outDir, file)));
      const precache = {
        version: hash.digest("hex").slice(0, 12),
        urls: files.map((file) => (file === "index.html" ? "./" : file)),
      };

      const path = join(outDir, SERVICE_WORKER_FILE);
      const source = await readFile(path, "utf8");
      const placeholder = /(["'`])__PRECACHE__\1/;
      if (!placeholder.test(source)) throw new Error(`${SERVICE_WORKER_FILE} has no __PRECACHE__ placeholder.`);
      // The placeholder is a string that the service worker parses, so the list goes in as a JSON string.
      await writeFile(path, source.replace(placeholder, () => JSON.stringify(JSON.stringify(precache))));
    },
  };
}

export default defineConfig({
  // Relative asset URLs let dist/ be deployed under any path.
  base: "./",
  // A missing file must return 404. With the default, the server returns index.html for it, and Transformers.js
  // then reads that page as an optional model file such as processor_config.json.
  appType: "mpa",
  worker: { format: "es", plugins: () => [dropBundledOnnxRuntime()] },
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  plugins: [injectPrecacheList()],
  build: {
    target: "es2023",
    rollupOptions: {
      input: { index: "index.html", "service-worker": "src/pwa/service-worker.ts" },
      output: {
        // The service worker needs a fixed name at the top of dist/, because its folder is the scope it controls.
        entryFileNames: ({ name }) => (name === "service-worker" ? SERVICE_WORKER_FILE : "assets/[name]-[hash].js"),
      },
    },
  },
});
