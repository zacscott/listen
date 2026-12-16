import { pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import { SAMPLE_RATE } from "../constants.ts";
import { TRANSCRIBER_DTYPES, type Device } from "../models.ts";

/** Speech to text with a Moonshine model. */
export class Transcriber {
  readonly device: Device;
  readonly #pipeline: AutomaticSpeechRecognitionPipeline;

  private constructor(device: Device, asrPipeline: AutomaticSpeechRecognitionPipeline) {
    this.device = device;
    this.#pipeline = asrPipeline;
  }

  /** Loads the model on WebGPU when the browser has it, and on WASM otherwise. */
  static async load(modelId: string, onProgress: (percent: number) => void): Promise<Transcriber> {
    const hasWebGpu = "gpu" in navigator && (await navigator.gpu.requestAdapter()) !== null;
    if (hasWebGpu) {
      try {
        return await Transcriber.#loadOn("webgpu", modelId, onProgress);
      } catch (error) {
        // Some phones report a WebGPU adapter and then fail to run the model on it.
        console.warn("WebGPU failed, using WASM.", error);
      }
    }
    return Transcriber.#loadOn("wasm", modelId, onProgress);
  }

  static async #loadOn(device: Device, modelId: string, onProgress: (percent: number) => void): Promise<Transcriber> {
    const asrPipeline = await pipeline("automatic-speech-recognition", modelId, {
      device,
      dtype: TRANSCRIBER_DTYPES[device],
      progress_callback: (progress) => {
        if (progress.status === "progress") onProgress(Math.round(progress.progress));
      },
    });
    // The first WebGPU inference compiles shaders, which takes seconds. Doing it here keeps the first utterance fast.
    await asrPipeline(new Float32Array(SAMPLE_RATE));
    return new Transcriber(device, asrPipeline);
  }

  /** Transcribes up to 30 seconds of 16 kHz mono audio. */
  async transcribe(audio: Float32Array): Promise<string> {
    const output = await this.#pipeline(audio);
    const { text } = Array.isArray(output) ? output[0] ?? { text: "" } : output;
    return text.trim();
  }

  /** Frees the memory of the model. */
  async dispose(): Promise<void> {
    await this.#pipeline.dispose();
  }
}
