import type { Slide, TranscriptMetadata, Utterance } from "../transcript/transcript.ts";

/** Everything the page knows about one transcript, as an export format receives it. */
export interface TranscriptDocument {
  utterances: readonly Utterance[];
  /** In time order. */
  slides: readonly Slide[];
  metadata: TranscriptMetadata;
}

interface FormatDetails {
  /** A stable name for the format, used as the option value in the page. */
  readonly id: string;
  /** The name shown in the page. */
  readonly label: string;
  /** The file extension without the dot. */
  readonly extension: string;
  readonly mimeType: string;
}

/** One way to write the transcript as text, for copying or for a file. */
export interface TextFormat extends FormatDetails {
  serialize(document: TranscriptDocument): string;
}

/** One way to write the transcript as a file that is not text, so it can be downloaded but not copied. */
export interface FileFormat extends FormatDetails {
  pack(document: TranscriptDocument): Promise<Blob>;
}

export type ExportFormat = TextFormat | FileFormat;

export function isTextFormat(format: ExportFormat): format is TextFormat {
  return "serialize" in format;
}
