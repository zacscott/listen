import { AutoModel, AutoProcessor, type PreTrainedModel, type Processor } from "@huggingface/transformers";
import { SAMPLE_RATE } from "../constants.ts";
import { SPEAKER_MODEL } from "../models.ts";
import { normalize } from "./speaker-registry.ts";

/** The model reads at most this much of an utterance. More audio costs time and barely changes the embedding. */
const MAX_EMBEDDING_SAMPLES = 10 * SAMPLE_RATE;

/** Turns speech into an embedding, a vector that describes the voice, with a WeSpeaker model. */
export class SpeakerEmbedder {
  readonly #processor: Processor;
  readonly #model: PreTrainedModel;

  private constructor(processor: Processor, model: PreTrainedModel) {
    this.#processor = processor;
    this.#model = model;
  }

  static async load(): Promise<SpeakerEmbedder> {
    const processor = await AutoProcessor.from_pretrained(SPEAKER_MODEL.id);
    const model = await AutoModel.from_pretrained(SPEAKER_MODEL.id, { dtype: SPEAKER_MODEL.dtype, device: "wasm" });
    return new SpeakerEmbedder(processor, model);
  }

  /** Returns an embedding of length 1 for 16 kHz mono speech. */
  async embed(speech: Float32Array): Promise<Float32Array> {
    const inputs = await this.#processor(speech.subarray(0, MAX_EMBEDDING_SAMPLES));
    const { last_hidden_state: embedding } = await this.#model(inputs);
    return normalize(Float32Array.from(embedding.data));
  }
}
