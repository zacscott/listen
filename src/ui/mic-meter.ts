/** One bar is drawn for every this many levels, so that the bars move about ten times a second. */
const LEVELS_PER_BAR = 3;

/**
 * The moving bars on the record button. Each bar shows how loud the microphone was a moment ago,
 * and the newest level enters on the right.
 */
export class MicMeter {
  readonly #bars: HTMLElement[];
  #levels: number[];
  #loudestSinceLastBar = 0;
  #levelsSinceLastBar = 0;

  /** `element` holds one child element per bar. */
  constructor(element: HTMLElement) {
    this.#bars = [...element.children].filter((child) => child instanceof HTMLElement);
    this.#levels = this.#bars.map(() => 0);
  }

  /** Adds the level of one microphone chunk, from 0 to 1. */
  push(level: number): void {
    this.#loudestSinceLastBar = Math.max(this.#loudestSinceLastBar, level);
    this.#levelsSinceLastBar += 1;
    if (this.#levelsSinceLastBar < LEVELS_PER_BAR) return;

    this.#levels = [...this.#levels.slice(1), this.#loudestSinceLastBar];
    this.#loudestSinceLastBar = 0;
    this.#levelsSinceLastBar = 0;
    this.#draw();
  }

  /** Flattens the bars when the recording stops or pauses. */
  reset(): void {
    this.#levels = this.#bars.map(() => 0);
    this.#draw();
  }

  #draw(): void {
    this.#bars.forEach((bar, index) => bar.style.setProperty("--level", String(this.#levels[index] ?? 0)));
  }
}
