import { SAMPLE_RATE } from "../constants.ts";

/**
 * The thresholds come from a test on 17 utterances by three voices. Two utterances of 1.5 seconds or more scored
 * 0.38 or more for the same voice and 0.22 or less for different voices. Shorter utterances scored up to 0.31
 * against the wrong speaker.
 */

/** An utterance with less speech than this gives an embedding that is too noisy to define a speaker. */
const MIN_RELIABLE_SAMPLES = 1.5 * SAMPLE_RATE;

/** An utterance belongs to the closest known speaker at or above this cosine similarity. */
const SAME_SPEAKER_SIMILARITY = 0.35;

/** Scales a vector to length 1, so that a dot product of two vectors is their cosine similarity. */
export function normalize(vector: Float32Array): Float32Array {
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  a.forEach((value, i) => (sum += value * (b[i] ?? 0)));
  return sum;
}

/** Remembers the voice of each speaker and matches new utterances to them. It runs no model. */
export class SpeakerRegistry {
  /** One entry per speaker. Each entry is the sum of the embeddings of that speaker's reliable utterances. */
  #speakers: Float32Array[] = [];

  /**
   * Returns the speaker number for one utterance, starting at 1.
   * Returns null when the utterance matches no known speaker and is too short to define a new one.
   * `embedding` must have length 1.
   */
  identify(embedding: Float32Array, speechSamples: number): number | null {
    let closest = -1;
    let closestSimilarity = -Infinity;
    this.#speakers.forEach((sum, index) => {
      const similarity = dot(embedding, normalize(sum));
      if (similarity > closestSimilarity) {
        closest = index;
        closestSimilarity = similarity;
      }
    });

    const isReliable = speechSamples >= MIN_RELIABLE_SAMPLES;
    const closestSum = this.#speakers[closest];
    if (closestSum && closestSimilarity >= SAME_SPEAKER_SIMILARITY) {
      if (isReliable) this.#speakers[closest] = closestSum.map((value, i) => value + (embedding[i] ?? 0));
      return closest + 1;
    }
    if (!isReliable) return null;

    this.#speakers.push(embedding);
    return this.#speakers.length;
  }

  reset(): void {
    this.#speakers = [];
  }
}
