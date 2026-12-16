import { SAMPLE_RATE } from "../constants.ts";

/** An utterance starts when the speech probability of a chunk is above this value. */
const SPEECH_START_PROBABILITY = 0.3;

/** After an utterance has started, it continues while the probability is at or above this value. */
const SPEECH_CONTINUE_PROBABILITY = 0.1;

/** An utterance ends after this much silence. A shorter pause is treated as a breath. */
const END_SILENCE_SAMPLES = 0.4 * SAMPLE_RATE;

/** An utterance with less speech than this is noise. */
const MIN_SPEECH_SAMPLES = 0.25 * SAMPLE_RATE;

/** Moonshine was trained on audio of up to 30 seconds, so a longer utterance is split. */
export const MAX_UTTERANCE_SAMPLES = 30 * SAMPLE_RATE;

/** How many chunks before the first speech chunk are kept, so the first syllable is not cut off. */
const PRE_ROLL_CHUNKS = 3;

/** A copy of an utterance at one moment. The times count from when the transcript was last empty. */
export interface UtteranceSnapshot {
  id: number;
  startSeconds: number;
  /** When the speech ends. The trailing silence is not counted. */
  endSeconds: number;
  audio: Float32Array;
}

export interface EndedUtterance extends UtteranceSnapshot {
  /** How many samples at the start of `audio` come before the trailing silence. */
  speechSamples: number;
  /** False when the utterance is too short to be speech. */
  hasEnoughSpeech: boolean;
}

/**
 * Cuts a stream of audio chunks into utterances, given the speech probability of each chunk.
 * It runs no model, so the caller supplies the probability.
 */
export class UtteranceDetector {
  readonly #samples = new Float32Array(MAX_UTTERANCE_SAMPLES);
  #length = 0;
  #id = 0;
  #isActive = false;
  #startSeconds = 0;
  #trailingSilenceSamples = 0;
  #preRoll: Float32Array[] = [];
  #samplesHeard = 0;

  /** True while an utterance is in progress. */
  get isActive(): boolean {
    return this.#isActive;
  }

  /** The id of the utterance in progress, or of the last one. Ids start at 1. */
  get id(): number {
    return this.#id;
  }

  /** How many samples the utterance in progress holds. */
  get length(): number {
    return this.#length;
  }

  /** Adds one chunk. Returns the utterance when this chunk ends it. */
  accept(chunk: Float32Array, speechProbability: number): EndedUtterance | null {
    const isSpeech =
      speechProbability > SPEECH_START_PROBABILITY ||
      (this.#isActive && speechProbability >= SPEECH_CONTINUE_PROBABILITY);
    this.#samplesHeard += chunk.length;

    if (!this.#isActive) {
      if (!isSpeech) {
        this.#preRoll.push(chunk);
        if (this.#preRoll.length > PRE_ROLL_CHUNKS) this.#preRoll.shift();
        return null;
      }
      this.#start(chunk.length);
    }

    this.#append(chunk);
    this.#trailingSilenceSamples = isSpeech ? 0 : this.#trailingSilenceSamples + chunk.length;

    const hasRoomForNextChunk = this.#length + chunk.length <= MAX_UTTERANCE_SAMPLES;
    if (this.#trailingSilenceSamples >= END_SILENCE_SAMPLES || !hasRoomForNextChunk) return this.#end();
    return null;
  }

  /** Copies the utterance in progress, for an interim transcription. */
  snapshot(): UtteranceSnapshot {
    const speechSamples = this.#length - this.#trailingSilenceSamples;
    return {
      id: this.#id,
      startSeconds: this.#startSeconds,
      endSeconds: this.#startSeconds + speechSamples / SAMPLE_RATE,
      audio: this.#samples.slice(0, this.#length),
    };
  }

  /** Ends the utterance in progress when the audio stops. Returns null when there is none. */
  flush(): EndedUtterance | null {
    this.#preRoll = [];
    return this.#isActive ? this.#end() : null;
  }

  /** Starts the times from zero again. The page calls this for an empty transcript. */
  resetClock(): void {
    this.#samplesHeard = 0;
  }

  #start(firstChunkLength: number): void {
    this.#isActive = true;
    this.#id += 1;
    this.#length = 0;
    this.#trailingSilenceSamples = 0;
    for (const chunk of this.#preRoll) this.#append(chunk);
    this.#preRoll = [];
    this.#startSeconds = (this.#samplesHeard - firstChunkLength - this.#length) / SAMPLE_RATE;
  }

  #append(chunk: Float32Array): void {
    this.#samples.set(chunk, this.#length);
    this.#length += chunk.length;
  }

  #end(): EndedUtterance {
    this.#isActive = false;
    const speechSamples = this.#length - this.#trailingSilenceSamples;
    return { ...this.snapshot(), speechSamples, hasEnoughSpeech: speechSamples >= MIN_SPEECH_SAMPLES };
  }
}
