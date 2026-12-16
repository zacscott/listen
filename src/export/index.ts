import { zipFormat } from "./archive.ts";
import { isTextFormat, type ExportFormat, type TranscriptDocument } from "./format.ts";
import { markdownFormat } from "./markdown.ts";
import { vttFormat } from "./vtt.ts";

export { isTextFormat };
export type { ExportFormat, TranscriptDocument };

/** The formats the page offers, in the order shown. To add a format, write an ExportFormat and list it here. */
export const EXPORT_FORMATS: readonly ExportFormat[] = [markdownFormat, vttFormat, zipFormat];

/** Writes the transcript in the format, as the contents of a file. */
export async function exportFile(format: ExportFormat, document: TranscriptDocument): Promise<Blob> {
  if (isTextFormat(format)) return new Blob([format.serialize(document)], { type: format.mimeType });
  return format.pack(document);
}

/** Saves a file through the browser's download dialog. */
export function download(fileName: string, content: Blob): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(content);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}
