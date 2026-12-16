import { describe, expect, it } from "vitest";
import { CHUNK_SAMPLES, SAMPLE_RATE } from "../constants.ts";
import { MAX_UTTERANCE_SAMPLES, UtteranceDetector, type EndedUtterance } from "./utterance-detector.ts";

const SPEECH = 0.9;
const SILENCE = 0;
const CHUNK_SECONDS = CHUNK_SAMPLES / SAMPLE_RATE;

/** Feeds chunks with the same probability and returns the utterances that ended. */
function feed(detector: UtteranceDetector, probability: number, chunkCount: number): EndedUtterance[] {
  const ended: EndedUtterance[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const utterance = detector.accept(new Float32Array(CHUNK_SAMPLES).fill(probability), probability);
    if (utterance) ended.push(utterance);
  }
  return ended;
}

describe("UtteranceDetector", () => {
  it("stays idle during silence", () => {
    const detector = new UtteranceDetector();
    expect(feed(detector, SILENCE, 100)).toEqual([]);
    expect(detector.isActive).toBe(false);
  });

  it("ends an utterance after 0.4 seconds of silence and reports when the speech was", () => {
    const detector = new UtteranceDetector();
    feed(detector, SILENCE, 10);
    expect(feed(detector, SPEECH, 40)).toEqual([]);
    expect(detector.isActive).toBe(true);

    const [utterance, ...others] = feed(detector, SILENCE, 13);

    expect(others).toEqual([]);
    expect(utterance).toMatchObject({ id: 1, hasEnoughSpeech: true });
    // The utterance starts 3 chunks early, because the detector keeps a pre-roll.
    expect(utterance?.startSeconds).toBeCloseTo(7 * CHUNK_SECONDS);
    expect(utterance?.endSeconds).toBeCloseTo(50 * CHUNK_SECONDS);
    expect(utterance?.speechSamples).toBe(43 * CHUNK_SAMPLES);
    expect(utterance?.audio).toHaveLength(56 * CHUNK_SAMPLES);
    expect(detector.isActive).toBe(false);
  });

  it("keeps one utterance across a pause shorter than 0.4 seconds", () => {
    const detector = new UtteranceDetector();
    feed(detector, SPEECH, 20);
    expect(feed(detector, SILENCE, 6)).toEqual([]);
    feed(detector, SPEECH, 20);

    expect(feed(detector, SILENCE, 13)).toHaveLength(1);
    expect(detector.id).toBe(1);
  });

  it("continues an utterance at a probability that would not start one", () => {
    const detector = new UtteranceDetector();
    feed(detector, 0.2, 50);
    expect(detector.isActive).toBe(false);

    feed(detector, SPEECH, 10);
    feed(detector, 0.2, 50);
    expect(detector.isActive).toBe(true);
  });

  it("marks a very short sound as not enough speech", () => {
    const detector = new UtteranceDetector();
    feed(detector, SPEECH, 2);
    expect(feed(detector, SILENCE, 13)).toMatchObject([{ hasEnoughSpeech: false }]);
  });

  it("splits speech that is longer than the model accepts", () => {
    const detector = new UtteranceDetector();
    const chunksInMaxUtterance = Math.floor(MAX_UTTERANCE_SAMPLES / CHUNK_SAMPLES);

    const ended = feed(detector, SPEECH, chunksInMaxUtterance + 10);

    expect(ended).toHaveLength(1);
    expect(ended[0]?.audio.length).toBeLessThanOrEqual(MAX_UTTERANCE_SAMPLES);
    expect(detector.id).toBe(2);
    expect(detector.isActive).toBe(true);
  });

  it("ends the utterance in progress on flush", () => {
    const detector = new UtteranceDetector();
    expect(detector.flush()).toBeNull();

    feed(detector, SPEECH, 20);
    expect(detector.flush()).toMatchObject({ id: 1, speechSamples: 20 * CHUNK_SAMPLES });
    expect(detector.flush()).toBeNull();
  });

  it("copies the utterance in progress for an interim transcription", () => {
    const detector = new UtteranceDetector();
    feed(detector, SPEECH, 5);
    const snapshot = detector.snapshot();
    feed(detector, SPEECH, 5);

    expect(snapshot.audio).toHaveLength(5 * CHUNK_SAMPLES);
    expect(detector.length).toBe(10 * CHUNK_SAMPLES);
  });

  it("counts time across utterances until the clock is reset", () => {
    const detector = new UtteranceDetector();
    feed(detector, SPEECH, 20);
    feed(detector, SILENCE, 13);
    feed(detector, SILENCE, 17);
    feed(detector, SPEECH, 20);
    expect(detector.flush()?.startSeconds).toBeCloseTo(47 * CHUNK_SECONDS);

    detector.resetClock();
    feed(detector, SPEECH, 20);
    expect(detector.flush()?.startSeconds).toBe(0);
  });
});
