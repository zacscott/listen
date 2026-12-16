import { SAMPLE_RATE } from "../constants.ts";

/** Averages the channels of a recording into one channel. Every channel must have the same length. */
export function mixToMono(channels: readonly Float32Array[]): Float32Array {
  const mono = new Float32Array(channels[0]?.length ?? 0);
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) mono[i] = (mono[i] ?? 0) + (channel[i] ?? 0) / channels.length;
  }
  return mono;
}

/**
 * Estimates when the recording in a file started. A recorder writes the file when the recording ends,
 * so the start is the time the file was last changed minus the length of the audio.
 */
export function fileStartTime(lastModifiedMilliseconds: number, sampleCount: number): Date {
  return new Date(lastModifiedMilliseconds - (sampleCount / SAMPLE_RATE) * 1000);
}

/** Decodes an audio or video file to 16 kHz mono samples. Throws when the browser can't read the file. */
export async function decodeFile(file: File): Promise<Float32Array> {
  // decodeAudioData resamples to the sample rate of the context it is called on.
  const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
  return mixToMono(channels);
}
