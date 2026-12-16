import { describe, expect, it } from "vitest";
import type { Utterance } from "../transcript/transcript.ts";
import type { TranscriptDocument } from "./format.ts";
import { zipFormat } from "./archive.ts";
import { EXPORT_FORMATS } from "./index.ts";
import { markdownFormat, serializeMarkdown } from "./markdown.ts";
import { formatVttTime, vttFormat } from "./vtt.ts";
import { crc32, createZip } from "./zip.ts";

function utterance(overrides: Partial<Utterance>): Utterance {
  return { id: 1, startSeconds: 0, endSeconds: 1, text: "Hello.", isFinal: true, speaker: null, speakerName: null, ...overrides };
}

function transcriptDocument(utterances: Utterance[]): TranscriptDocument {
  return { utterances, slides: [], metadata: { recordedAt: null, durationSeconds: 0 } };
}

describe("formatVttTime", () => {
  it("writes hours, minutes, seconds and milliseconds", () => {
    expect(formatVttTime(0)).toBe("00:00:00.000");
    expect(formatVttTime(5.472)).toBe("00:00:05.472");
    expect(formatVttTime(3725.5)).toBe("01:02:05.500");
  });

  it("carries a rounded millisecond into the next second", () => {
    expect(formatVttTime(59.9996)).toBe("00:01:00.000");
  });
});

describe("vttFormat", () => {
  it("writes one cue per utterance after the header", () => {
    const vtt = vttFormat.serialize(
      transcriptDocument([
        utterance({ startSeconds: 0.25, endSeconds: 2.4, text: "Hello." }),
        utterance({ id: 2, startSeconds: 3, endSeconds: 4.5, text: "Hi.", speaker: 2, speakerName: "Sam" }),
      ]),
    );
    expect(vtt).toBe(
      "WEBVTT\n\n00:00:00.250 --> 00:00:02.400\nHello.\n\n00:00:03.000 --> 00:00:04.500\n<v Sam>Hi.\n",
    );
  });

  it("writes only the header for an empty transcript", () => {
    expect(vttFormat.serialize(transcriptDocument([]))).toBe("WEBVTT\n");
  });

  it("escapes characters that WebVTT reads as markup", () => {
    const vtt = vttFormat.serialize(
      transcriptDocument([utterance({ text: "a < b & c", speaker: 1, speakerName: "R&D <x>" })]),
    );
    expect(vtt).toContain("<v R&amp;D &lt;x>a &lt; b &amp; c");
  });
});

describe("markdownFormat", () => {
  it("writes the recording details as frontmatter, then the utterances", () => {
    const markdown = markdownFormat.serialize({
      utterances: [
        utterance({ text: "Thursday night then." }),
        utterance({ id: 2, text: "Yes.", speaker: 2, speakerName: "Sam" }),
      ],
      slides: [{ seconds: 0, image: new Blob() }],
      metadata: { recordedAt: new Date("2026-12-14T03:30:00Z"), durationSeconds: 65 },
    });

    expect(markdown).toBe(
      '---\nrecorded: 2026-12-14T03:30:00.000Z\nduration: "1:05"\n---\n\nThursday night then.\n\n**Sam:** Yes.\n',
    );
  });

  it("leaves out the recorded time when the transcript has none", () => {
    expect(markdownFormat.serialize(transcriptDocument([utterance({})]))).toBe(
      '---\nduration: "0:00"\n---\n\nHello.\n',
    );
  });
});

describe("serializeMarkdown with slide paths", () => {
  it("puts each slide where it appeared", () => {
    const markdown = serializeMarkdown(
      {
        utterances: [utterance({ startSeconds: 0, text: "Welcome." }), utterance({ id: 2, startSeconds: 70, text: "Next." })],
        slides: [
          { seconds: 0, image: new Blob() },
          { seconds: 62, image: new Blob() },
        ],
        metadata: { recordedAt: null, durationSeconds: 75 },
      },
      ["slides/slide-01.jpg", "slides/slide-02.jpg"],
    );

    expect(markdown).toBe(
      '---\nduration: "1:15"\n---\n\nWelcome.\n\n![Slide at 0:00](slides/slide-01.jpg)\n\n' +
        "![Slide at 1:02](slides/slide-02.jpg)\n\nNext.\n",
    );
  });
});

/** Reads a little-endian number out of a zip archive. */
async function zipBytes(blob: Blob): Promise<{ bytes: Uint8Array; view: DataView; text: string }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, view: new DataView(bytes.buffer), text: new TextDecoder("latin1").decode(bytes) };
}

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("createZip", () => {
  it("stores each file and lists it in the directory at the end", async () => {
    const data = new TextEncoder().encode("hello");
    const { bytes, view, text } = await zipBytes(createZip([{ path: "a/b.txt", data }, { path: "c.txt", data }], new Date(2026, 11, 14)));

    // The first file header: its signature, then the size and the checksum of the data.
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(crc32(data));
    expect(view.getUint32(18, true)).toBe(5);
    expect(text.slice(30, 42)).toBe("a/b.txthello");

    // The end record: the number of files, and where the directory starts.
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50);
  });
});

describe("zipFormat", () => {
  it("packs both text formats and the slide images", async () => {
    const blob = await zipFormat.pack({
      utterances: [utterance({})],
      slides: [{ seconds: 3, image: new Blob(["JPEG"]) }],
      metadata: { recordedAt: null, durationSeconds: 1 },
    });
    const { text } = await zipBytes(blob);

    for (const path of ["transcript.md", "transcript.vtt", "slides/slide-01.jpg"]) expect(text).toContain(path);
    expect(text).toContain("![Slide at 0:03](slides/slide-01.jpg)");
  });
});

describe("EXPORT_FORMATS", () => {
  it("gives every format a different id", () => {
    const ids = EXPORT_FORMATS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
