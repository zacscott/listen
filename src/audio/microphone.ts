import { SAMPLE_RATE } from "../constants.ts";
// Vite builds the processor as its own file and gives us the URL, because an audio worklet loads from a URL.
import chunkProcessorUrl from "./chunk-processor.ts?worker&url";

/** An open microphone. Call stop() to release it. */
export interface Microphone {
  /** Stops the chunks but keeps the microphone open, so that resume() is instant. */
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): void;
}

/** Opens the microphone and calls `onChunk` with each chunk of CHUNK_SAMPLES samples at 16 kHz. */
export async function startMicrophone(onChunk: (chunk: Float32Array) => void): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
  await audioContext.audioWorklet.addModule(chunkProcessorUrl);

  const chunkNode = new AudioWorkletNode(audioContext, "chunk-processor");
  chunkNode.port.onmessage = (event: MessageEvent<Float32Array>) => onChunk(event.data);
  audioContext.createMediaStreamSource(stream).connect(chunkNode);

  return {
    pause: () => audioContext.suspend(),
    resume: () => audioContext.resume(),
    stop() {
      for (const track of stream.getTracks()) track.stop();
      void audioContext.close();
    },
  };
}
