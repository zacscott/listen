import { SlideDetector, THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH, toThumbnail } from "./slide-detector.ts";

/** The time between the frames the scan looks at. A slide that shows for less than this can be missed. */
const STEP_SECONDS = 2;

/** A kept frame is made no wider than this, which keeps slide text readable and the files small. */
const MAX_SLIDE_WIDTH = 1280;
const JPEG_QUALITY = 0.85;

export interface VideoScanHandlers {
  /** Runs for each kept frame. `seconds` is the time in the video and `image` is a JPEG. */
  onSlide(seconds: number, image: Blob): void;
  onProgress(percent: number): void;
}

function once(target: EventTarget, type: string): Promise<void> {
  return new Promise((resolve) => target.addEventListener(type, () => resolve(), { once: true }));
}

/** Opens the file in a video element. Returns null when the file has no picture or the browser can't play it. */
async function openVideo(url: string): Promise<HTMLVideoElement | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.src = url;
  // The first frame can be drawn once "loadeddata" has fired.
  const outcome = await Promise.race([
    once(video, "loadeddata").then(() => "loaded"),
    once(video, "error").then(() => "failed"),
  ]);
  const hasPicture = outcome === "loaded" && video.videoWidth > 0 && Number.isFinite(video.duration);
  return hasPicture ? video : null;
}

async function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  const scale = Math.min(1, MAX_SLIDE_WIDTH / video.videoWidth);
  const canvas = new OffscreenCanvas(Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY });
}

/**
 * Looks through the picture of a video file for slide changes, and reports a screenshot of each new slide.
 * It does nothing for a file with no picture, such as an audio recording.
 */
export async function scanVideo(file: File, { onSlide, onProgress }: VideoScanHandlers): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const video = await openVideo(url);
    if (!video) return;

    const thumbnailCanvas = new OffscreenCanvas(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
    const context = thumbnailCanvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    const detector = new SlideDetector();
    for (let seconds = 0; seconds < video.duration; seconds += STEP_SECONDS) {
      const seeked = once(video, "seeked");
      video.currentTime = seconds;
      await seeked;

      context.drawImage(video, 0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
      const { data } = context.getImageData(0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
      const isLastFrame = seconds + STEP_SECONDS >= video.duration;
      if (detector.accept(seconds, toThumbnail(data), isLastFrame)) onSlide(seconds, await captureFrame(video));
      onProgress(Math.round((seconds / video.duration) * 100));
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
