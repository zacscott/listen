import { AutoModel, PretrainedConfig, Tensor, type PreTrainedModel } from "@huggingface/transformers";
import { SAMPLE_RATE } from "../constants.ts";
import { VAD_MODEL } from "../models.ts";

/** Voice activity detection with Silero VAD. It scores how likely each audio chunk is to hold speech. */
export class Vad {
  readonly #model: PreTrainedModel;
  readonly #sampleRate = new Tensor("int64", [SAMPLE_RATE], []);
  /** Silero VAD is recurrent. It takes its own state from the previous chunk as an input. */
  #state = Vad.#emptyState();

  private constructor(model: PreTrainedModel) {
    this.#model = model;
  }

  static async load(): Promise<Vad> {
    const model = await AutoModel.from_pretrained(VAD_MODEL.id, {
      // The repository has no model type that Transformers.js knows, so it runs as a plain ONNX model.
      config: new PretrainedConfig({ model_type: "custom" }),
      dtype: VAD_MODEL.dtype,
      device: "wasm",
    });
    return new Vad(model);
  }

  /** Returns the probability, from 0 to 1, that the chunk holds speech. The chunk must hold CHUNK_SAMPLES samples. */
  async speechProbability(chunk: Float32Array): Promise<number> {
    const input = new Tensor("float32", chunk, [1, chunk.length]);
    const { stateN, output } = await this.#model({ input, sr: this.#sampleRate, state: this.#state });
    this.#state = stateN;
    return output.data[0];
  }

  /** Forgets the audio heard so far. Call this between two recordings. */
  reset(): void {
    this.#state = Vad.#emptyState();
  }

  static #emptyState(): Tensor {
    return new Tensor("float32", new Float32Array(2 * 1 * 128), [2, 1, 128]);
  }
}
