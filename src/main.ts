/** Runs the page. It sends microphone or file audio to the worker and shows the text that comes back. */

import { decodeFile, fileStartTime } from "./audio/decode.ts";
import { audioLevel } from "./audio/level.ts";
import { startMicrophone, type Microphone } from "./audio/microphone.ts";
import { SAMPLE_RATE } from "./constants.ts";
import { download, exportFile, EXPORT_FORMATS, isTextFormat, type ExportFormat, type TranscriptDocument } from "./export/index.ts";
import { TRANSCRIPTION_MODELS } from "./models.ts";
import type { PageMessage, WorkerMessage } from "./protocol.ts";
import { formatClock } from "./transcript/format-clock.ts";
import { loadStoredTranscript, storeTranscript } from "./transcript/storage.ts";
import { Transcript } from "./transcript/transcript.ts";
import { TranscriptView } from "./transcript/view.ts";
import { MicMeter } from "./ui/mic-meter.ts";
import { ScreenAwake } from "./ui/screen-awake.ts";
import { scanVideo } from "./video/scan-video.ts";

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`index.html has no ${type.name} with the id "${id}".`);
  return found;
}

const statusElement = element("status", HTMLElement);
const detailsElement = element("details", HTMLElement);
const toggleButton = element("toggle", HTMLButtonElement);
const stopButton = element("stop", HTMLButtonElement);
const copyButton = element("copy", HTMLButtonElement);
const clearButton = element("clear", HTMLButtonElement);
const fileButton = element("file-button", HTMLButtonElement);
const fileInput = element("file", HTMLInputElement);
const modelSelect = element("model", HTMLSelectElement);
const formatSelect = element("format", HTMLSelectElement);

/** The URL path of the folder that holds models/ and ort/. The workers can't work it out from their own URLs. */
const basePath = new URL(import.meta.env.BASE_URL, document.baseURI).pathname;

const transcript = new Transcript();
const transcriptView = new TranscriptView(element("transcript", HTMLElement), (speaker, name) => {
  // Every utterance of the speaker is redrawn, so the new name shows everywhere.
  for (const utterance of transcript.renameSpeaker(speaker, name)) transcriptView.render(utterance);
  storeTranscript(transcript.save());
});
const micMeter = new MicMeter(element("mic-meter", HTMLElement));
const screenAwake = new ScreenAwake();

const worker = new Worker(new URL("./worker/worker.ts", import.meta.url), { type: "module" });

type RecordingState = "idle" | "recording" | "paused";

/** What the record button shows and what the status line says in each state. */
const RECORDING_STATES = {
  idle: { icon: "mic", label: "Start recording", status: "Stopped" },
  recording: { icon: "pause", label: "Pause recording", status: "Listening…" },
  paused: { icon: "mic", label: "Resume recording", status: "Paused" },
} as const satisfies Record<RecordingState, object>;

let recordingState: RecordingState = "idle";

/** The open microphone, or null when the state is idle. */
let microphone: Microphone | null = null;

/**
 * How many seconds of audio the page has sent to the worker since the last clear.
 * The worker counts the same audio to time the utterances, so this is the time on its clock where the next audio starts.
 */
let secondsSent = 0;

/** How far the work on the picked file is, from 0 to 100. */
let fileProgress = { transcript: 0, slides: 0 };

/** Resolves when the scan of the picked file for slides ends. */
let slideScan: Promise<void> = Promise.resolve();

function send(message: PageMessage, transfer: Transferable[] = []): void {
  worker.postMessage(message, transfer);
}

function setStatus(text: string): void {
  statusElement.textContent = text;
}

/** Disables the controls that start or reset work, while the worker loads a model or the page works on a file. */
function setBusy(isBusy: boolean): void {
  toggleButton.disabled = isBusy;
  fileButton.disabled = isBusy;
  modelSelect.disabled = isBusy;
  clearButton.disabled = isBusy;
}

function renderFileProgress(): void {
  const { transcript: transcribed, slides } = fileProgress;
  const parts = [
    ...(transcribed < 100 ? [`Transcribing ${transcribed}%`] : []),
    ...(slides > 0 && slides < 100 ? [`Finding slides ${slides}%`] : []),
  ];
  setStatus(parts.join(" · "));
}

function setIcon(button: HTMLButtonElement, icon: string): void {
  button.querySelector("use")?.setAttribute("href", `#icon-${icon}`);
}

function setRecordingState(state: RecordingState): void {
  const { icon, label, status } = RECORDING_STATES[state];
  recordingState = state;
  toggleButton.dataset.state = state;
  toggleButton.title = label;
  toggleButton.ariaLabel = label;
  setIcon(toggleButton, icon);
  stopButton.hidden = state === "idle";
  fileButton.disabled = state !== "idle";
  // A paused recording keeps the screen on too, because a locked phone would close the microphone.
  screenAwake.set(state !== "idle");
  setStatus(status);
}

/** Shows when the recording started and how long the transcript is. */
function renderDetails(): void {
  const { recordedAt, durationSeconds } = transcript.metadata;
  const recorded = recordedAt?.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  detailsElement.textContent = recorded ? `${recorded} · ${formatClock(durationSeconds)}` : "";
}

function currentDocument(): TranscriptDocument {
  return { utterances: transcript.utterances, slides: transcript.slides, metadata: transcript.metadata };
}

function handleWorkerMessage(message: WorkerMessage): void {
  switch (message.type) {
    case "loading":
      // A saved model is only read into memory, which takes a moment. A percentage would look like a download.
      setStatus(message.isSaved ? "Starting model…" : `Downloading model ${message.percent}%`);
      break;
    case "ready":
      setStatus(`Ready (${message.device})`);
      setBusy(false);
      break;
    case "text": {
      const change = transcript.applyText(message);
      if (change.kind === "updated") transcriptView.render(change.utterance);
      if (change.kind === "removed") transcriptView.remove(change.id);
      // Interim text is not stored, so only final text changes what a reload brings back.
      if (message.final) storeTranscript(transcript.save());
      renderDetails();
      break;
    }
    case "speaker": {
      const utterance = transcript.setSpeaker(message.id, message.speaker);
      if (utterance) transcriptView.render(utterance);
      storeTranscript(transcript.save());
      break;
    }
    case "file_progress":
      fileProgress.transcript = message.percent;
      renderFileProgress();
      break;
    case "file_done":
      fileProgress.transcript = 100;
      renderFileProgress();
      // The scan of a video for slides can take longer than its transcription.
      void slideScan.then(() => {
        setStatus("Done");
        setBusy(false);
        screenAwake.set(false);
      });
      break;
    case "error":
      setStatus(`Error: ${message.message}`);
      break;
  }
}

function loadModel(): void {
  setBusy(true);
  setStatus("Starting model…");
  send({ type: "load", modelId: modelSelect.value, basePath });
}

async function startRecording(): Promise<void> {
  microphone = await startMicrophone((chunk) => {
    micMeter.push(audioLevel(chunk));
    secondsSent += chunk.length / SAMPLE_RATE;
    send({ type: "audio", chunk }, [chunk.buffer]);
  });
  transcript.markStarted(new Date());
  setRecordingState("recording");
}

async function pauseRecording(): Promise<void> {
  await microphone?.pause();
  // The worker ends the utterance in progress, so its final text arrives during the pause.
  send({ type: "stop" });
  micMeter.reset();
  setRecordingState("paused");
}

async function resumeRecording(): Promise<void> {
  await microphone?.resume();
  setRecordingState("recording");
}

function stopRecording(): void {
  microphone?.stop();
  microphone = null;
  send({ type: "stop" });
  micMeter.reset();
  setRecordingState("idle");
}

async function transcribeFile(file: File): Promise<void> {
  setBusy(true);
  screenAwake.set(true);
  setStatus("Reading file…");
  try {
    const samples = await decodeFile(file);
    transcript.markStarted(fileStartTime(file.lastModified, samples.length));
    const fileStartSeconds = secondsSent;
    secondsSent += samples.length / SAMPLE_RATE;
    send({ type: "file", samples }, [samples.buffer]);

    fileProgress = { transcript: 0, slides: 0 };
    slideScan = findSlides(file, fileStartSeconds);
  } catch (error) {
    setStatus(`Can't read this file: ${error instanceof Error ? error.message : String(error)}`);
    setBusy(false);
    screenAwake.set(false);
  }
}

/** Scans a video file for slides and adds them to the transcript. `startSeconds` is where the file starts in it. */
async function findSlides(file: File, startSeconds: number): Promise<void> {
  try {
    await scanVideo(file, {
      onSlide: (seconds, image) => transcriptView.addSlide(transcript.addSlide(startSeconds + seconds, image)),
      onProgress(percent) {
        fileProgress.slides = percent;
        renderFileProgress();
      },
    });
  } catch (error) {
    // The transcript is still good without the slides.
    console.warn("The scan for slides failed.", error);
  }
  fileProgress.slides = 100;
}

function selectedFormat(): ExportFormat {
  const format = EXPORT_FORMATS.find(({ id }) => id === formatSelect.value);
  if (!format) throw new Error(`No export format has the id "${formatSelect.value}".`);
  return format;
}

function addOptions(select: HTMLSelectElement, options: readonly { id: string; label: string }[]): void {
  select.replaceChildren(...options.map(({ id, label }) => new Option(label, id)));
}

worker.onmessage = (event: MessageEvent<WorkerMessage>) => handleWorkerMessage(event.data);
worker.onerror = (event) => setStatus(`Error: ${event.message}`);

/** The record button starts, pauses or resumes, by the state it is in. */
toggleButton.addEventListener("click", async () => {
  const action = { idle: startRecording, recording: pauseRecording, paused: resumeRecording }[recordingState];
  toggleButton.disabled = true;
  try {
    await action();
  } catch (error) {
    setStatus(`Microphone error: ${error instanceof Error ? error.message : String(error)}`);
  }
  toggleButton.disabled = false;
});

stopButton.addEventListener("click", stopRecording);

fileButton.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) void transcribeFile(file);
  // Clearing the value lets the user pick the same file again.
  fileInput.value = "";
});

modelSelect.addEventListener("change", () => {
  if (recordingState !== "idle") stopRecording();
  loadModel();
});

// Only a text format can be copied.
formatSelect.addEventListener("change", () => {
  copyButton.disabled = !isTextFormat(selectedFormat());
});

copyButton.addEventListener("click", async () => {
  const format = selectedFormat();
  if (!isTextFormat(format)) return;
  try {
    await navigator.clipboard.writeText(format.serialize(currentDocument()));
  } catch {
    setStatus("The browser did not allow the copy.");
    return;
  }
  // The button has no text, so a tick for a moment is the only sign that the copy worked.
  setIcon(copyButton, "check");
  setTimeout(() => setIcon(copyButton, "copy"), 1200);
});

element("download", HTMLButtonElement).addEventListener("click", async () => {
  const format = selectedFormat();
  const timestamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  download(`transcript-${timestamp}.${format.extension}`, await exportFile(format, currentDocument()));
});

clearButton.addEventListener("click", () => {
  transcript.clear();
  transcriptView.clear();
  secondsSent = 0;
  // A recording that is still open carries on into the empty transcript, so that transcript starts now.
  if (recordingState !== "idle") transcript.markStarted(new Date());
  storeTranscript(transcript.save());
  renderDetails();
  // The worker starts its times and speaker numbers again for the empty transcript.
  send({ type: "clear" });
});

addOptions(modelSelect, TRANSCRIPTION_MODELS);
addOptions(formatSelect, EXPORT_FORMATS);

// Asks the browser not to delete the cached models when storage runs low. The app works when the browser refuses.
void navigator.storage?.persist?.();

// The service worker lets the installed app start without a network. Only a build has one.
if (import.meta.env.PROD) {
  navigator.serviceWorker?.register("service-worker.js").catch((error: unknown) => {
    console.warn("The service worker did not register, so the app needs a network to start.", error);
  });
}

// Brings back the transcript that was on the page before a reload.
const storedTranscript = loadStoredTranscript();
if (storedTranscript) {
  transcript.restore(storedTranscript);
  for (const utterance of transcript.utterances) transcriptView.render(utterance);
  renderDetails();
}

loadModel();
