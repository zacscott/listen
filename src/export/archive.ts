import type { FileFormat } from "./format.ts";
import { serializeMarkdown } from "./markdown.ts";
import { vttFormat } from "./vtt.ts";
import { createZip } from "./zip.ts";

/** The path of a slide image inside the archive, for example "slides/slide-03.jpg" for the third slide. */
export function slidePath(index: number): string {
  return `slides/slide-${String(index + 1).padStart(2, "0")}.jpg`;
}

/**
 * A zip archive with the transcript as Markdown and as WebVTT, and the slide images in slides/.
 * The Markdown shows each slide where it appeared.
 */
export const zipFormat: FileFormat = {
  id: "zip",
  label: ".zip",
  extension: "zip",
  mimeType: "application/zip",
  pack: async (document) => {
    const text = (content: string): Uint8Array => new TextEncoder().encode(content);
    const slidePaths = document.slides.map((_, index) => slidePath(index));
    const images = await Promise.all(document.slides.map(async ({ image }) => new Uint8Array(await image.arrayBuffer())));

    return createZip(
      [
        { path: "transcript.md", data: text(serializeMarkdown(document, slidePaths)) },
        { path: "transcript.vtt", data: text(vttFormat.serialize(document)) },
        ...images.map((data, index) => ({ path: slidePath(index), data })),
      ],
      new Date(),
    );
  },
};
