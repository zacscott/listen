import { describe, expect, it } from "vitest";
import { changedCells, SlideDetector, THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH, toThumbnail } from "./slide-detector.ts";

/** A black thumbnail with white in the first `whiteCells` cells of the top row of the grid. A cell is 20 pixels wide. */
function thumbnail(whiteCells: number): Uint8Array {
  const pixels = new Uint8Array(THUMBNAIL_WIDTH * THUMBNAIL_HEIGHT);
  for (let y = 0; y < 15; y++) pixels.fill(255, y * THUMBNAIL_WIDTH, y * THUMBNAIL_WIDTH + whiteCells * 20);
  return pixels;
}

describe("toThumbnail", () => {
  it("turns each RGBA pixel into one brightness", () => {
    const rgba = Uint8ClampedArray.of(255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255);
    expect([...toThumbnail(rgba)]).toEqual([255, 0, 149]);
  });
});

describe("changedCells", () => {
  it("counts the cells of the grid that changed", () => {
    expect(changedCells(thumbnail(0), thumbnail(0))).toBe(0);
    expect(changedCells(thumbnail(0), thumbnail(3))).toBe(3);
    expect(changedCells(thumbnail(2), thumbnail(8))).toBe(6);
  });

  it("ignores a change as small as video noise", () => {
    const noisy = thumbnail(0).map((_, index) => (index % 2) * 6);
    expect(changedCells(thumbnail(0), noisy)).toBe(0);
  });
});

describe("SlideDetector", () => {
  it("keeps the first frame", () => {
    expect(new SlideDetector().accept(0, thumbnail(0))).toBe(true);
  });

  it("keeps a frame that differs from the last kept frame", () => {
    const detector = new SlideDetector();
    detector.accept(0, thumbnail(0));

    expect(detector.accept(60, thumbnail(0))).toBe(false);
    expect(detector.accept(62, thumbnail(6))).toBe(true);
  });

  it("ignores a change as small as a webcam tile", () => {
    const detector = new SlideDetector();
    detector.accept(0, thumbnail(0));

    expect(detector.accept(120, thumbnail(2))).toBe(false);
  });

  it("keeps at most one frame a minute, and then the slide that is showing", () => {
    const detector = new SlideDetector();
    detector.accept(0, thumbnail(0));

    expect(detector.accept(20, thumbnail(6))).toBe(false);
    expect(detector.accept(40, thumbnail(8))).toBe(false);
    expect(detector.accept(60, thumbnail(8))).toBe(true);
    expect(detector.accept(62, thumbnail(8))).toBe(false);
  });

  it("keeps the last frame inside the minute when it shows a new slide", () => {
    const detector = new SlideDetector();
    detector.accept(0, thumbnail(0));

    expect(detector.accept(20, thumbnail(6), true)).toBe(true);
    expect(detector.accept(22, thumbnail(6), true)).toBe(false);
  });
});
