import type { Utterance } from "../transcript/transcript.ts";
import type { TextFormat } from "./format.ts";

/** Formats seconds as hh:mm:ss.mmm, the timestamp format of WebVTT. */
export function formatVttTime(seconds: number): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  const milliseconds = Math.round(seconds * 1000);
  const wholeSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor(wholeSeconds / 60) % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(wholeSeconds % 60)}.${pad(milliseconds % 1000, 3)}`;
}

function cue({ startSeconds, endSeconds, speakerName, text }: Utterance): string {
  // WebVTT reads "&" and "<" as the start of an entity or a tag.
  const escape = (value: string): string => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  // A ">" would end the voice tag early, so it can't be part of the name.
  const voice = speakerName === null ? "" : `<v ${escape(speakerName).replaceAll(">", "")}>`;
  return `${formatVttTime(startSeconds)} --> ${formatVttTime(endSeconds)}\n${voice}${escape(text)}`;
}

/** WebVTT subtitles. Each utterance is one cue, and the speaker is a voice tag. */
export const vttFormat: TextFormat = {
  id: "vtt",
  label: ".vtt",
  extension: "vtt",
  mimeType: "text/vtt",
  serialize: ({ utterances }) => ["WEBVTT", ...utterances.map(cue)].join("\n\n") + "\n",
};
