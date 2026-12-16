/** The messages that the page and the worker send each other. */

import type { Device } from "./models.ts";

export type PageMessage =
  /** Loads the models. `basePath` is the URL path of the folder that holds models/ and ort/, for example "/". */
  | { type: "load"; modelId: string; basePath: string }
  /** One microphone chunk of CHUNK_SAMPLES samples. */
  | { type: "audio"; chunk: Float32Array }
  /** A whole decoded file, as 16 kHz mono samples. */
  | { type: "file"; samples: Float32Array }
  /** The microphone stopped or paused, so the utterance in progress ends here. */
  | { type: "stop" }
  /** The page cleared the transcript. */
  | { type: "clear" };

export type WorkerMessage =
  /** `isSaved` is true when the browser holds the model from an earlier visit, so nothing is downloaded. */
  | { type: "loading"; percent: number; isSaved: boolean }
  | { type: "ready"; device: Device }
  | TextMessage
  /** Sent after the final text, when the worker recognises the speaker. */
  | { type: "speaker"; id: number; speaker: number }
  | { type: "file_progress"; percent: number }
  | { type: "file_done" }
  | { type: "error"; message: string };

/** Interim or final text for one utterance. Empty final text means the utterance was noise. */
export interface TextMessage {
  type: "text";
  id: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  final: boolean;
}
