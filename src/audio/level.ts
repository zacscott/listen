/** A quiet voice has an RMS of about 0.02 and a loud one about 0.2, so this gain spreads speech over 0 to 1. */
const GAIN = 5;

/** Returns how loud a chunk of samples is, from 0 for silence to 1 for loud speech. */
export function audioLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumOfSquares = 0;
  for (const sample of samples) sumOfSquares += sample * sample;
  return Math.min(1, Math.sqrt(sumOfSquares / samples.length) * GAIN);
}
