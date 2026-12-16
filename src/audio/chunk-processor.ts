/** Runs on the audio thread. It posts the microphone samples to the page in chunks. */

import { CHUNK_SAMPLES } from "../constants.ts";
import { Chunker } from "./chunker.ts";

class ChunkProcessor extends AudioWorkletProcessor {
  readonly #chunker = new Chunker(CHUNK_SAMPLES, (chunk) => this.port.postMessage(chunk, [chunk.buffer]));

  process(inputs: Float32Array[][]): boolean {
    // The browser passes no channel data when the microphone stream has ended.
    const samples = inputs[0]?.[0];
    if (samples) this.#chunker.push(samples);
    return true;
  }
}

registerProcessor("chunk-processor", ChunkProcessor);
