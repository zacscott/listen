import { describe, expect, it } from "vitest";
import { Chunker } from "./chunker.ts";
import { fileStartTime, mixToMono } from "./decode.ts";
import { audioLevel } from "./level.ts";

describe("Chunker", () => {
  it("regroups samples of any size into fixed chunks and keeps the remainder", () => {
    const chunks: number[][] = [];
    const chunker = new Chunker(4, (chunk) => chunks.push([...chunk]));

    chunker.push(Float32Array.of(1, 2, 3));
    expect(chunks).toEqual([]);
    chunker.push(Float32Array.of(4, 5, 6, 7, 8, 9));

    expect(chunks).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
  });

  it("gives each chunk its own array", () => {
    const chunks: Float32Array[] = [];
    const chunker = new Chunker(2, (chunk) => chunks.push(chunk));
    chunker.push(Float32Array.of(1, 2, 3, 4));

    expect(chunks[0]?.buffer).not.toBe(chunks[1]?.buffer);
  });
});

describe("fileStartTime", () => {
  it("subtracts the length of the audio from the time the file was last changed", () => {
    const lastModified = Date.parse("2026-12-14T03:31:00Z");
    expect(fileStartTime(lastModified, 16000 * 60).toISOString()).toBe("2026-12-14T03:30:00.000Z");
  });
});

describe("mixToMono", () => {
  it("averages the channels", () => {
    expect([...mixToMono([Float32Array.of(1, 0, -1), Float32Array.of(0, 0, 1)])]).toEqual([0.5, 0, 0]);
  });

  it("returns a single channel unchanged", () => {
    expect([...mixToMono([Float32Array.of(0.25, -0.5)])]).toEqual([0.25, -0.5]);
  });

  it("returns no samples for no channels", () => {
    expect(mixToMono([])).toHaveLength(0);
  });
});

describe("audioLevel", () => {
  it("is 0 for silence and for no samples", () => {
    expect(audioLevel(new Float32Array(512))).toBe(0);
    expect(audioLevel(new Float32Array(0))).toBe(0);
  });

  it("grows with loudness and stops at 1", () => {
    const quiet = audioLevel(new Float32Array(512).fill(0.02));
    const loud = audioLevel(new Float32Array(512).fill(0.1));
    expect(quiet).toBeGreaterThan(0);
    expect(loud).toBeGreaterThan(quiet);
    expect(audioLevel(new Float32Array(512).fill(1))).toBe(1);
  });
});
