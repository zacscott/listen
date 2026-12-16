import type { TextMessage } from "../protocol.ts";

export interface Utterance {
  id: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  /** False while the worker may still change the text. */
  isFinal: boolean;
  /** The speaker number, starting at 1, or null when the worker did not recognise the speaker. */
  speaker: number | null;
  /** The name the user gave the speaker, or "Speaker 1" and so on. Null when `speaker` is null. */
  speakerName: string | null;
}

/** A screenshot of a video, taken where the picture changed to a new slide. */
export interface Slide {
  /** When the slide appeared, counted from the start of the transcript. */
  seconds: number;
  /** A JPEG. */
  image: Blob;
}

/** Facts about the recording that need no model. */
export interface TranscriptMetadata {
  /** When the first recording or file of this transcript started, or null for an empty transcript. */
  recordedAt: Date | null;
  /** When the last utterance ends, counted from the start of the transcript. */
  durationSeconds: number;
}

/** The part of a transcript that the page keeps across a reload. Interim text and slides are not kept. */
export interface SavedTranscript {
  /** An ISO 8601 time, or null. */
  recordedAt: string | null;
  utterances: StoredUtterance[];
  /** The names the user typed, as [speaker number, name]. */
  speakerNames: [number, string][];
}

/** What the transcript did with a text message, so the view knows what to draw. */
export type TextChange =
  | { kind: "updated"; utterance: Utterance }
  | { kind: "removed"; id: number }
  | { kind: "unchanged" };

/** An utterance as the transcript stores it. The speaker name is looked up on every read, so a rename reaches all. */
type StoredUtterance = Omit<Utterance, "speakerName">;

/** The utterances the worker has reported, in the order they started, and the names of their speakers. */
export class Transcript {
  readonly #utterances = new Map<number, StoredUtterance>();
  /** The names the user typed, by speaker number. */
  readonly #speakerNames = new Map<number, string>();
  readonly #slides: Slide[] = [];
  #recordedAt: Date | null = null;
  /**
   * The worker counts ids, times and speaker numbers from zero after a reload. These are added to what it sends,
   * so new utterances follow the restored ones and a new voice never takes the number of a restored speaker.
   */
  #offset = { id: 0, seconds: 0, speaker: 0 };

  get metadata(): TranscriptMetadata {
    const ends = [...this.#utterances.values()].map(({ endSeconds }) => endSeconds);
    return { recordedAt: this.#recordedAt, durationSeconds: Math.max(0, ...ends) };
  }

  /** Records when the audio started. Only the first call after a clear counts. */
  markStarted(startedAt: Date): void {
    this.#recordedAt ??= startedAt;
  }

  get utterances(): readonly Utterance[] {
    return [...this.#utterances.values()].map((utterance) => this.#withSpeakerName(utterance));
  }

  /** The slides in time order. */
  get slides(): readonly Slide[] {
    return this.#slides;
  }

  /** Adds a slide. `workerSeconds` is on the clock of the worker, like the times in its text messages. */
  addSlide(workerSeconds: number, image: Blob): Slide {
    const slide = { seconds: workerSeconds + this.#offset.seconds, image };
    this.#slides.push(slide);
    this.#slides.sort((a, b) => a.seconds - b.seconds);
    return slide;
  }

  applyText(message: TextMessage): TextChange {
    const { text, final } = message;
    const id = message.id + this.#offset.id;
    const startSeconds = message.startSeconds + this.#offset.seconds;
    const endSeconds = message.endSeconds + this.#offset.seconds;
    if (!text) {
      // Empty final text means the utterance was noise. Empty interim text only means no words yet.
      if (!final || !this.#utterances.delete(id)) return { kind: "unchanged" };
      return { kind: "removed", id };
    }

    const speaker = this.#utterances.get(id)?.speaker ?? null;
    const utterance = { id, startSeconds, endSeconds, text, isFinal: final, speaker };
    this.#utterances.set(id, utterance);
    return { kind: "updated", utterance: this.#withSpeakerName(utterance) };
  }

  /** Takes the ids as the worker sent them. Returns the changed utterance, or null when the transcript no longer holds it. */
  setSpeaker(id: number, speaker: number): Utterance | null {
    const utterance = this.#utterances.get(id + this.#offset.id);
    if (!utterance) return null;
    utterance.speaker = speaker + this.#offset.speaker;
    return this.#withSpeakerName(utterance);
  }

  /** Names a speaker and returns every utterance of that speaker. An empty name restores "Speaker 1" and so on. */
  renameSpeaker(speaker: number, name: string): Utterance[] {
    const trimmedName = name.trim();
    if (trimmedName) this.#speakerNames.set(speaker, trimmedName);
    else this.#speakerNames.delete(speaker);
    return this.utterances.filter((utterance) => utterance.speaker === speaker);
  }

  /** Removes the utterances, the slides, the speaker names and the start time. The page must also clear the worker. */
  clear(): void {
    this.#utterances.clear();
    this.#slides.length = 0;
    this.#speakerNames.clear();
    this.#recordedAt = null;
    this.#offset = { id: 0, seconds: 0, speaker: 0 };
  }

  save(): SavedTranscript {
    return {
      recordedAt: this.#recordedAt?.toISOString() ?? null,
      utterances: [...this.#utterances.values()].filter(({ isFinal }) => isFinal),
      speakerNames: [...this.#speakerNames],
    };
  }

  /** Replaces the contents with a saved transcript. Call it before the worker sends anything. */
  restore({ recordedAt, utterances, speakerNames }: SavedTranscript): void {
    this.clear();
    for (const utterance of utterances) this.#utterances.set(utterance.id, { ...utterance });
    for (const [speaker, name] of speakerNames) this.#speakerNames.set(speaker, name);
    this.#recordedAt = recordedAt === null ? null : new Date(recordedAt);
    this.#offset = {
      id: Math.max(0, ...utterances.map(({ id }) => id)),
      seconds: Math.max(0, ...utterances.map(({ endSeconds }) => endSeconds)),
      speaker: Math.max(0, ...utterances.map(({ speaker }) => speaker ?? 0)),
    };
  }

  #withSpeakerName(utterance: StoredUtterance): Utterance {
    const { speaker } = utterance;
    const speakerName = speaker === null ? null : (this.#speakerNames.get(speaker) ?? `Speaker ${speaker}`);
    return { ...utterance, speakerName };
  }
}
