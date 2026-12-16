/** Detects speech in 16 kHz mono audio, transcribes each utterance and labels its speaker. */

import { CHUNK_SAMPLES } from "../constants.ts";
import type { PageMessage, WorkerMessage } from "../protocol.ts";
import { configureRuntime } from "../runtime.ts";
import { isModelSaved } from "./saved-models.ts";
import { InterimPacer } from "./interim-pacer.ts";
import { SerialQueue } from "./serial-queue.ts";
import { SpeakerEmbedder } from "./speaker-embedder.ts";
import { SpeakerRegistry } from "./speaker-registry.ts";
import { Transcriber } from "./transcriber.ts";
import { UtteranceDetector, type EndedUtterance, type UtteranceSnapshot } from "./utterance-detector.ts";
import { Vad } from "./vad.ts";

interface Models {
  vad: Vad;
  transcriber: Transcriber;
  speakerEmbedder: SpeakerEmbedder;
}

let models: Models | null = null;

// Transformers.js can't run two inferences at once, so every model call goes through this queue.
const modelQueue = new SerialQueue();

// Each page message is fully handled before the next one, so the detector below has one writer.
const messageQueue = new SerialQueue();

const detector = new UtteranceDetector();
const interimPacer = new InterimPacer();
const speakers = new SpeakerRegistry();

function post(message: WorkerMessage): void {
  self.postMessage(message);
}

/** Tells the page about a failure in work that nothing waits for. */
function reportError(error: unknown): void {
  post({ type: "error", message: error instanceof Error ? error.message : String(error) });
}

function loadedModels(): Models {
  if (!models) throw new Error("The page sent audio before the models finished loading.");
  return models;
}

/** Loads the models. On a later call it only replaces the transcription model. */
async function load(modelId: string, basePath: string): Promise<void> {
  configureRuntime(basePath);
  const isSaved = await isModelSaved(modelId);
  // Loading a model ends with a test inference, so it waits in the model queue like any other inference.
  await modelQueue.run(async () => {
    const previous = models;
    await previous?.transcriber.dispose();
    models = {
      vad: previous?.vad ?? (await Vad.load()),
      speakerEmbedder: previous?.speakerEmbedder ?? (await SpeakerEmbedder.load()),
      transcriber: await Transcriber.load(modelId, (percent) => post({ type: "loading", percent, isSaved })),
    };
    post({ type: "ready", device: models.transcriber.device });
  });
}

async function transcribe(utterance: UtteranceSnapshot, final: boolean): Promise<void> {
  const { transcriber } = loadedModels();
  const text = await modelQueue.run(() => transcriber.transcribe(utterance.audio));
  const { id, startSeconds, endSeconds } = utterance;
  post({ type: "text", id, startSeconds, endSeconds, text, final });
}

async function transcribeInterim(): Promise<void> {
  const utterance = detector.snapshot();
  interimPacer.start(utterance.id, utterance.audio.length);
  const startedAt = performance.now();
  await transcribe(utterance, false);
  interimPacer.finish(performance.now() - startedAt);
}

async function identifySpeaker(utterance: EndedUtterance): Promise<void> {
  const { speakerEmbedder } = loadedModels();
  const speech = utterance.audio.subarray(0, utterance.speechSamples);
  const embedding = await modelQueue.run(() => speakerEmbedder.embed(speech));
  const speaker = speakers.identify(embedding, utterance.speechSamples);
  if (speaker !== null) post({ type: "speaker", id: utterance.id, speaker });
}

function finishUtterance(utterance: EndedUtterance): void {
  if (!utterance.hasEnoughSpeech) {
    // The page may already show interim text for this utterance. Empty final text removes it.
    const { id, startSeconds, endSeconds } = utterance;
    post({ type: "text", id, startSeconds, endSeconds, text: "", final: true });
    return;
  }
  // The speaker model runs after the transcription, so it never delays the final text.
  transcribe(utterance, true).catch(reportError);
  identifySpeaker(utterance).catch(reportError);
}

async function handleChunk(chunk: Float32Array, allowInterim: boolean): Promise<void> {
  const { vad } = loadedModels();
  const speechProbability = await modelQueue.run(() => vad.speechProbability(chunk));

  const ended = detector.accept(chunk, speechProbability);
  if (ended) {
    finishUtterance(ended);
    return;
  }
  if (allowInterim && detector.isActive && interimPacer.shouldStart(detector.id, detector.length)) {
    transcribeInterim().catch(reportError);
  }
}

/** Ends the utterance in progress when the audio stops. */
function handleStop(): void {
  const ended = detector.flush();
  if (ended) finishUtterance(ended);
  loadedModels().vad.reset();
}

async function handleFile(samples: Float32Array): Promise<void> {
  for (let offset = 0; offset + CHUNK_SAMPLES <= samples.length; offset += CHUNK_SAMPLES) {
    // A file is processed faster than real time, so interim text would only slow it down.
    await handleChunk(samples.subarray(offset, offset + CHUNK_SAMPLES), false);
    if (offset % (CHUNK_SAMPLES * 100) === 0) {
      post({ type: "file_progress", percent: Math.round((offset / samples.length) * 100) });
    }
  }
  handleStop();
  await modelQueue.idle();
  post({ type: "file_done" });
}

/** Starts the times and the speaker numbers again for an empty transcript. */
function handleClear(): void {
  detector.resetClock();
  speakers.reset();
}

function handleMessage(message: PageMessage): void | Promise<void> {
  switch (message.type) {
    case "load":
      return load(message.modelId, message.basePath);
    case "audio":
      return handleChunk(message.chunk, true);
    case "file":
      return handleFile(message.samples);
    case "stop":
      return handleStop();
    case "clear":
      return handleClear();
  }
}

self.onmessage = (event: MessageEvent<PageMessage>) => {
  messageQueue.run(() => handleMessage(event.data)).catch(reportError);
};
