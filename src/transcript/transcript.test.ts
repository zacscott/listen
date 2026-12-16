import { describe, expect, it } from "vitest";
import type { TextMessage } from "../protocol.ts";
import { formatClock } from "./format-clock.ts";
import { loadStoredTranscript, storeTranscript } from "./storage.ts";
import { Transcript } from "./transcript.ts";

function text(overrides: Partial<TextMessage>): TextMessage {
  return { type: "text", id: 1, startSeconds: 0, endSeconds: 1, text: "Hello", final: false, ...overrides };
}

describe("Transcript", () => {
  it("replaces interim text with final text for the same utterance", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ text: "Hel" }));
    const change = transcript.applyText(text({ text: "Hello.", final: true }));

    expect(change).toMatchObject({ kind: "updated", utterance: { text: "Hello.", isFinal: true } });
    expect(transcript.utterances).toHaveLength(1);
  });

  it("removes an utterance when its final text is empty", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ text: "Uh" }));

    expect(transcript.applyText(text({ text: "", final: true }))).toEqual({ kind: "removed", id: 1 });
    expect(transcript.utterances).toHaveLength(0);
  });

  it("ignores empty text for an utterance it does not hold", () => {
    const transcript = new Transcript();
    expect(transcript.applyText(text({ text: "", final: true }))).toEqual({ kind: "unchanged" });
    expect(transcript.applyText(text({ text: "" }))).toEqual({ kind: "unchanged" });
  });

  it("names a speaker by number until the user renames it", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ final: true }));

    expect(transcript.setSpeaker(1, 2)).toMatchObject({ speaker: 2, speakerName: "Speaker 2" });
    expect(transcript.setSpeaker(99, 2)).toBeNull();
  });

  it("applies a new speaker name to every utterance of that speaker", () => {
    const transcript = new Transcript();
    for (const id of [1, 2, 3]) transcript.applyText(text({ id, final: true }));
    transcript.setSpeaker(1, 1);
    transcript.setSpeaker(2, 2);
    transcript.setSpeaker(3, 1);

    const renamed = transcript.renameSpeaker(1, "  Zac ");

    expect(renamed.map(({ id }) => id)).toEqual([1, 3]);
    expect(transcript.utterances.map(({ speakerName }) => speakerName)).toEqual(["Zac", "Speaker 2", "Zac"]);
  });

  it("keeps the name for utterances the speaker says later", () => {
    const transcript = new Transcript();
    transcript.renameSpeaker(1, "Zac");
    transcript.applyText(text({ final: true }));

    expect(transcript.setSpeaker(1, 1)).toMatchObject({ speakerName: "Zac" });
  });

  it("restores the numbered name when the user clears the name", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ final: true }));
    transcript.setSpeaker(1, 1);
    transcript.renameSpeaker(1, "Zac");

    expect(transcript.renameSpeaker(1, "  ")).toMatchObject([{ speakerName: "Speaker 1" }]);
  });

  it("forgets utterances and speaker names when cleared", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ final: true }));
    transcript.renameSpeaker(1, "Zac");
    transcript.clear();
    transcript.applyText(text({ final: true }));

    expect(transcript.setSpeaker(1, 1)).toMatchObject({ speakerName: "Speaker 1" });
    expect(transcript.utterances).toHaveLength(1);
  });
});

describe("Transcript metadata", () => {
  it("is empty for an empty transcript", () => {
    expect(new Transcript().metadata).toEqual({ recordedAt: null, durationSeconds: 0 });
  });

  it("reports the latest end of an utterance as the duration", () => {
    const transcript = new Transcript();
    transcript.applyText(text({ id: 1, endSeconds: 4, final: true }));
    transcript.applyText(text({ id: 2, endSeconds: 9.5, final: true }));
    transcript.applyText(text({ id: 3, endSeconds: 7, final: true }));

    expect(transcript.metadata.durationSeconds).toBe(9.5);
  });

  it("keeps the first start time until the transcript is cleared", () => {
    const transcript = new Transcript();
    const first = new Date("2026-12-14T03:00:00Z");
    transcript.markStarted(first);
    transcript.markStarted(new Date("2026-12-14T04:00:00Z"));
    expect(transcript.metadata.recordedAt).toBe(first);

    transcript.clear();
    expect(transcript.metadata.recordedAt).toBeNull();
  });
});

describe("Transcript slides", () => {
  it("keeps the slides in time order and forgets them when cleared", () => {
    const transcript = new Transcript();
    const image = new Blob();
    transcript.addSlide(60, image);
    transcript.addSlide(0, image);
    expect(transcript.slides.map(({ seconds }) => seconds)).toEqual([0, 60]);

    transcript.clear();
    expect(transcript.slides).toHaveLength(0);
  });
});

describe("Transcript save and restore", () => {
  function savedTranscript(): Transcript {
    const transcript = new Transcript();
    transcript.markStarted(new Date("2026-12-14T03:00:00Z"));
    transcript.applyText(text({ id: 1, endSeconds: 4, final: true }));
    transcript.applyText(text({ id: 2, startSeconds: 5, endSeconds: 9, text: "Hi.", final: true }));
    transcript.applyText(text({ id: 3, text: "Not fin" }));
    transcript.setSpeaker(2, 1);
    transcript.renameSpeaker(1, "Zac");

    const restored = new Transcript();
    // The page stores the saved transcript as JSON.
    restored.restore(JSON.parse(JSON.stringify(transcript.save())));
    return restored;
  }

  it("brings back the final utterances, the speaker names and the start time", () => {
    const restored = savedTranscript();

    expect(restored.utterances.map(({ id, text, speakerName }) => [id, text, speakerName])).toEqual([
      [1, "Hello", null],
      [2, "Hi.", "Zac"],
    ]);
    expect(restored.metadata).toEqual({ recordedAt: new Date("2026-12-14T03:00:00Z"), durationSeconds: 9 });
  });

  it("puts what the restarted worker sends after the restored utterances", () => {
    const restored = savedTranscript();
    const change = restored.applyText(text({ id: 1, startSeconds: 0, endSeconds: 2, text: "Again.", final: true }));

    expect(change).toMatchObject({ kind: "updated", utterance: { id: 3, startSeconds: 9, endSeconds: 11 } });
    expect(restored.setSpeaker(1, 1)).toMatchObject({ id: 3, speaker: 2, speakerName: "Speaker 2" });
    expect(restored.addSlide(1, new Blob()).seconds).toBe(10);
    expect(restored.utterances).toHaveLength(3);
  });

  it("counts from zero again after a clear", () => {
    const restored = savedTranscript();
    restored.clear();

    expect(restored.applyText(text({ id: 1, final: true }))).toMatchObject({ utterance: { id: 1, startSeconds: 0 } });
  });
});

describe("stored transcript", () => {
  function fakeStorage(): Storage {
    const items = new Map<string, string>();
    return {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    } as Storage;
  }

  it("returns what was stored", () => {
    const storage = fakeStorage();
    const saved = { recordedAt: null, utterances: [], speakerNames: [] };
    storeTranscript(saved, storage);

    expect(loadStoredTranscript(storage)).toEqual(saved);
  });

  it("returns null when nothing usable is stored", () => {
    const storage = fakeStorage();
    expect(loadStoredTranscript(storage)).toBeNull();

    storage.setItem("listen.transcript", "{broken");
    expect(loadStoredTranscript(storage)).toBeNull();

    storage.setItem("listen.transcript", '{"utterances": 3}');
    expect(loadStoredTranscript(storage)).toBeNull();
  });
});

describe("formatClock", () => {
  it("writes minutes and two-digit seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65.9)).toBe("1:05");
    expect(formatClock(3600)).toBe("60:00");
  });
});
