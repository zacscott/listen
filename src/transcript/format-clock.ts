/** Formats seconds as m:ss, for example 65.2 as "1:05". */
export function formatClock(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}
