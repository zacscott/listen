import { formatClock } from "../transcript/format-clock.ts";
import type { TranscriptMetadata } from "../transcript/transcript.ts";
import type { TextFormat, TranscriptDocument } from "./format.ts";

/** Builds the YAML frontmatter. The recorded time is left out when the transcript has none. */
function frontmatter({ recordedAt, durationSeconds }: TranscriptMetadata): string {
  const lines = [
    ...(recordedAt ? [`recorded: ${recordedAt.toISOString()}`] : []),
    // The quotes stop YAML reading "1:05" as a number in base 60.
    `duration: "${formatClock(durationSeconds)}"`,
  ];
  return ["---", ...lines, "---"].join("\n");
}

/**
 * Writes the transcript as Markdown with the recording details as YAML frontmatter.
 * Each utterance is one paragraph, with the speaker name in bold when the utterance has one.
 *
 * `slidePaths` holds the path of the image file of each slide, in the order of `document.slides`.
 * Each slide then becomes an image at its place in time. Without it the slides are left out,
 * because a Markdown file on its own has no images to point at.
 */
export function serializeMarkdown({ utterances, slides, metadata }: TranscriptDocument, slidePaths: readonly string[] = []): string {
  const paragraphs = [
    ...utterances.map(({ startSeconds, speakerName, text }) => ({
      seconds: startSeconds,
      text: speakerName === null ? text : `**${speakerName}:** ${text}`,
    })),
    ...slidePaths.flatMap((path, index) => {
      const slide = slides[index];
      return slide ? [{ seconds: slide.seconds, text: `![Slide at ${formatClock(slide.seconds)}](${path})` }] : [];
    }),
  ];
  // The sort keeps the order of equal times, so a slide follows an utterance that starts with it.
  paragraphs.sort((a, b) => a.seconds - b.seconds);
  return [frontmatter(metadata), ...paragraphs.map(({ text }) => text)].join("\n\n") + "\n";
}

export const markdownFormat: TextFormat = {
  id: "md",
  label: ".md",
  extension: "md",
  mimeType: "text/markdown",
  serialize: (document) => serializeMarkdown(document),
};
