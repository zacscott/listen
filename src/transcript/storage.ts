import type { SavedTranscript } from "./transcript.ts";

const STORAGE_KEY = "listen.transcript";

function isSavedTranscript(value: unknown): value is SavedTranscript {
  if (typeof value !== "object" || value === null) return false;
  const { recordedAt, utterances, speakerNames } = value as Record<string, unknown>;
  return (recordedAt === null || typeof recordedAt === "string") && Array.isArray(utterances) && Array.isArray(speakerNames);
}

/** Keeps the transcript in the browser, so that it is still there after a reload. */
export function storeTranscript(saved: SavedTranscript, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // The browser can refuse, for example in a private window or when storage is full.
    // The transcript on the page is not affected, so there is nothing to do.
  }
}

/** Returns the stored transcript, or null when there is none or the browser can't read it. */
export function loadStoredTranscript(storage: Storage = localStorage): SavedTranscript | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
    return isSavedTranscript(value) ? value : null;
  } catch {
    return null;
  }
}
