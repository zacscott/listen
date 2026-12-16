import { describe, expect, it } from "vitest";
import { SAMPLE_RATE } from "../constants.ts";
import { InterimPacer } from "./interim-pacer.ts";
import { SerialQueue } from "./serial-queue.ts";
import { normalize, SpeakerRegistry } from "./speaker-registry.ts";

const LONG = 3 * SAMPLE_RATE;
const SHORT = 1 * SAMPLE_RATE;

/** Builds an embedding of length 1 that points mostly along one axis, with a little of the next axis mixed in. */
function voice(axis: number, drift = 0): Float32Array {
  const vector = new Float32Array(8);
  vector[axis] = 1;
  vector[(axis + 1) % 8] = drift;
  return normalize(vector);
}

describe("SpeakerRegistry", () => {
  it("gives a new number to each new voice and the same number to a voice it has heard", () => {
    const registry = new SpeakerRegistry();
    expect(registry.identify(voice(0), LONG)).toBe(1);
    expect(registry.identify(voice(3), LONG)).toBe(2);
    expect(registry.identify(voice(0, 0.3), LONG)).toBe(1);
    expect(registry.identify(voice(3, 0.3), LONG)).toBe(2);
  });

  it("matches a short utterance to a known voice", () => {
    const registry = new SpeakerRegistry();
    registry.identify(voice(0), LONG);
    expect(registry.identify(voice(0, 0.5), SHORT)).toBe(1);
  });

  it("gives no number to a short utterance by an unknown voice", () => {
    const registry = new SpeakerRegistry();
    expect(registry.identify(voice(0), SHORT)).toBeNull();

    registry.identify(voice(0), LONG);
    expect(registry.identify(voice(3), SHORT)).toBeNull();
    // The short utterance defined no speaker, so the next new voice is still number 2.
    expect(registry.identify(voice(3), LONG)).toBe(2);
  });

  it("starts from speaker 1 again after a reset", () => {
    const registry = new SpeakerRegistry();
    registry.identify(voice(0), LONG);
    registry.reset();
    expect(registry.identify(voice(3), LONG)).toBe(1);
  });
});

describe("normalize", () => {
  it("scales a vector to length 1", () => {
    expect([...normalize(Float32Array.of(3, 4))]).toEqual([expect.closeTo(0.6), expect.closeTo(0.8)]);
  });
});

describe("InterimPacer", () => {
  const HALF_SECOND = 0.5 * SAMPLE_RATE;

  it("waits for half a second of new audio", () => {
    const pacer = new InterimPacer();
    expect(pacer.shouldStart(1, HALF_SECOND - 1)).toBe(false);
    expect(pacer.shouldStart(1, HALF_SECOND)).toBe(true);
  });

  it("does not start while an interim transcription is running", () => {
    const pacer = new InterimPacer();
    pacer.start(1, HALF_SECOND);
    expect(pacer.shouldStart(1, 10 * HALF_SECOND)).toBe(false);

    pacer.finish(10);
    expect(pacer.shouldStart(1, 2 * HALF_SECOND - 1)).toBe(false);
    expect(pacer.shouldStart(1, 2 * HALF_SECOND)).toBe(true);
  });

  it("counts a new utterance from zero", () => {
    const pacer = new InterimPacer();
    pacer.start(1, 20 * HALF_SECOND);
    pacer.finish(10);
    expect(pacer.shouldStart(2, HALF_SECOND)).toBe(true);
  });

  it("waits twice as long as the last interim transcription took", () => {
    const pacer = new InterimPacer();
    pacer.start(1, HALF_SECOND);
    pacer.finish(1000);
    expect(pacer.shouldStart(1, HALF_SECOND + 2 * SAMPLE_RATE - 1)).toBe(false);
    expect(pacer.shouldStart(1, HALF_SECOND + 2 * SAMPLE_RATE)).toBe(true);
  });
});

describe("SerialQueue", () => {
  it("runs tasks one at a time in the order they were added", async () => {
    const queue = new SerialQueue();
    const events: string[] = [];
    const task = (name: string, milliseconds: number) => async () => {
      events.push(`${name} start`);
      await new Promise((resolve) => setTimeout(resolve, milliseconds));
      events.push(`${name} end`);
      return name;
    };

    const results = await Promise.all([queue.run(task("slow", 20)), queue.run(task("fast", 0))]);

    expect(results).toEqual(["slow", "fast"]);
    expect(events).toEqual(["slow start", "slow end", "fast start", "fast end"]);
  });

  it("gives a failure to the caller and still runs the next task", async () => {
    const queue = new SerialQueue();
    const failed = queue.run(() => Promise.reject(new Error("no")));
    const next = queue.run(() => "ok");

    await expect(failed).rejects.toThrow("no");
    await expect(next).resolves.toBe("ok");
    await expect(queue.idle()).resolves.toBeUndefined();
  });
});
