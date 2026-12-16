/**
 * A small greyscale copy of a video frame, one byte per pixel, row by row.
 * It is THUMBNAIL_WIDTH wide and THUMBNAIL_HEIGHT high, which is small enough to hide video noise.
 */
export type Thumbnail = Uint8Array;

export const THUMBNAIL_WIDTH = 160;
export const THUMBNAIL_HEIGHT = 90;

/** The detector compares the frame in a grid of this many cells. */
const GRID_COLUMNS = 8;
const GRID_ROWS = 6;

/** A cell counts as changed when the brightness of its pixels, from 0 to 255, moved by more than this on average. */
const CELL_CHANGE = 4;

/**
 * A frame is a new slide when at least this many cells changed.
 * New text on a slide changes few pixels, but in many cells. A webcam tile in a corner changes many pixels in few cells.
 * In a test video, 10 to 13 cells changed between two text slides, and at most 1 while a slide stayed up.
 */
const SLIDE_CHANGE_CELLS = 5;

/** The shortest time between two kept frames. */
const MIN_SECONDS_BETWEEN_SLIDES = 60;

/** Converts RGBA pixels, as a canvas gives them, to a thumbnail. */
export function toThumbnail(rgba: Uint8ClampedArray): Thumbnail {
  const thumbnail = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < thumbnail.length; i++) {
    // The weights are how bright the eye sees red, green and blue. They add up to 256.
    thumbnail[i] = ((rgba[i * 4] ?? 0) * 77 + (rgba[i * 4 + 1] ?? 0) * 150 + (rgba[i * 4 + 2] ?? 0) * 29) >> 8;
  }
  return thumbnail;
}

/** Returns how many cells of the grid differ between two thumbnails. */
export function changedCells(a: Thumbnail, b: Thumbnail): number {
  const cellWidth = THUMBNAIL_WIDTH / GRID_COLUMNS;
  const cellHeight = THUMBNAIL_HEIGHT / GRID_ROWS;
  const differences = new Float64Array(GRID_COLUMNS * GRID_ROWS);
  for (let y = 0; y < THUMBNAIL_HEIGHT; y++) {
    const firstCellOfRow = Math.floor(y / cellHeight) * GRID_COLUMNS;
    for (let x = 0; x < THUMBNAIL_WIDTH; x++) {
      const pixel = y * THUMBNAIL_WIDTH + x;
      const cell = firstCellOfRow + Math.floor(x / cellWidth);
      differences[cell] = (differences[cell] ?? 0) + Math.abs((a[pixel] ?? 0) - (b[pixel] ?? 0));
    }
  }
  const pixelsPerCell = cellWidth * cellHeight;
  return differences.filter((difference) => difference / pixelsPerCell > CELL_CHANGE).length;
}

/**
 * Picks the frames of a video that show a new slide. It keeps the first frame, and then a frame that differs
 * from the last kept frame, but at most one a minute. A slide that comes and goes inside that minute is not kept.
 * The last frame of the video is the exception: it is kept whenever it differs, so the final slide is not lost.
 */
export class SlideDetector {
  #lastKept: { seconds: number; thumbnail: Thumbnail } | null = null;

  /** Takes the frames in time order. Returns true when the caller should keep this frame. */
  accept(seconds: number, thumbnail: Thumbnail, isLastFrame = false): boolean {
    const last = this.#lastKept;
    if (last) {
      if (!isLastFrame && seconds - last.seconds < MIN_SECONDS_BETWEEN_SLIDES) return false;
      if (changedCells(last.thumbnail, thumbnail) < SLIDE_CHANGE_CELLS) return false;
    }
    this.#lastKept = { seconds, thumbnail };
    return true;
  }
}
