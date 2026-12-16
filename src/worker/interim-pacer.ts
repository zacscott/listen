import { SAMPLE_RATE } from "../constants.ts";

/** The shortest amount of new audio between two interim transcriptions. */
const MIN_GAP_SAMPLES = 0.5 * SAMPLE_RATE;

/**
 * Decides when to transcribe an utterance that is still in progress.
 * On a slow device it waits longer between interim transcriptions, so that they don't delay the final text.
 */
export class InterimPacer {
  #isRunning = false;
  #gapSamples = MIN_GAP_SAMPLES;
  #lastUtteranceId = 0;
  #lastLength = 0;

  /** Returns true when the utterance has enough new audio and no interim transcription is running. */
  shouldStart(utteranceId: number, length: number): boolean {
    if (this.#isRunning) return false;
    const transcribedLength = utteranceId === this.#lastUtteranceId ? this.#lastLength : 0;
    return length - transcribedLength >= this.#gapSamples;
  }

  start(utteranceId: number, length: number): void {
    this.#isRunning = true;
    this.#lastUtteranceId = utteranceId;
    this.#lastLength = length;
  }

  /** Records how long the interim transcription took. The next gap is twice that long. */
  finish(elapsedMilliseconds: number): void {
    this.#isRunning = false;
    const elapsedSamples = (elapsedMilliseconds / 1000) * SAMPLE_RATE;
    this.#gapSamples = Math.max(MIN_GAP_SAMPLES, 2 * elapsedSamples);
  }
}
