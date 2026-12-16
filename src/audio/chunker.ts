/** Regroups a stream of samples into chunks of one fixed size. */
export class Chunker {
  readonly #onChunk: (chunk: Float32Array) => void;
  readonly #chunk: Float32Array;
  #length = 0;

  /** `onChunk` receives a new array each time, so the receiver can keep it or transfer it. */
  constructor(chunkSamples: number, onChunk: (chunk: Float32Array) => void) {
    this.#chunk = new Float32Array(chunkSamples);
    this.#onChunk = onChunk;
  }

  push(samples: Float32Array): void {
    let offset = 0;
    while (offset < samples.length) {
      const count = Math.min(samples.length - offset, this.#chunk.length - this.#length);
      this.#chunk.set(samples.subarray(offset, offset + count), this.#length);
      this.#length += count;
      offset += count;

      if (this.#length === this.#chunk.length) {
        this.#onChunk(this.#chunk.slice());
        this.#length = 0;
      }
    }
  }
}
