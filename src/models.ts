/** The models the app uses. The app loads them from here, and scripts/prepare-assets.ts downloads them from here. */

export type Device = "webgpu" | "wasm";

/** A quantisation level, as Transformers.js names it. */
export type Dtype = "fp32" | "q8" | "q4";

export const TRANSCRIPTION_MODELS = [
  { id: "onnx-community/moonshine-tiny-ONNX", label: "Tiny" },
  { id: "onnx-community/moonshine-base-ONNX", label: "Base" },
] as const;

/** Smaller decoder files on WASM, because a phone CPU is the slowest place this runs. */
export const TRANSCRIBER_DTYPES = {
  webgpu: { encoder_model: "fp32", decoder_model_merged: "q4" },
  wasm: { encoder_model: "fp32", decoder_model_merged: "q8" },
} as const satisfies Record<Device, Record<string, Dtype>>;

export const VAD_MODEL = { id: "onnx-community/silero-vad", dtype: "fp32" } as const;

export const SPEAKER_MODEL = { id: "onnx-community/wespeaker-voxceleb-resnet34-LM", dtype: "q8" } as const;

/** The suffix that a Hugging Face repository puts on the ONNX file of each quantisation level. */
const DTYPE_FILE_SUFFIX = {
  fp32: "",
  q8: "_quantized",
  q4: "_q4",
} as const satisfies Record<Dtype, string>;

function onnxFile(name: string, dtype: Dtype): string {
  return `onnx/${name}${DTYPE_FILE_SUFFIX[dtype]}.onnx`;
}

/** Lists the model weight files the app can request, as [{repository, files}]. */
export function requiredOnnxFiles(): { repository: string; files: string[] }[] {
  const transcriberFiles = new Set<string>();
  for (const dtypes of Object.values(TRANSCRIBER_DTYPES)) {
    for (const [name, dtype] of Object.entries(dtypes)) transcriberFiles.add(onnxFile(name, dtype));
  }

  return [
    ...TRANSCRIPTION_MODELS.map(({ id }) => ({ repository: id, files: [...transcriberFiles] })),
    { repository: VAD_MODEL.id, files: [onnxFile("model", VAD_MODEL.dtype)] },
    { repository: SPEAKER_MODEL.id, files: [onnxFile("model", SPEAKER_MODEL.dtype)] },
  ];
}
