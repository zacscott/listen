/**
 * Keeps the screen on while the app records or works on a file. A phone that locks its screen stops the
 * microphone and pauses the page, and a web page has no way to keep running after that.
 *
 * The browser drops the lock when the user leaves the page, so this takes it again when they come back.
 * The browser can also refuse the lock, for example in battery saver mode. The app works without it.
 */
export class ScreenAwake {
  #isWanted = false;
  #lock: WakeLockSentinel | null = null;

  constructor() {
    document.addEventListener("visibilitychange", () => {
      if (this.#isWanted && document.visibilityState === "visible") void this.#take();
    });
  }

  set(isWanted: boolean): void {
    this.#isWanted = isWanted;
    if (isWanted) {
      void this.#take();
    } else {
      void this.#lock?.release();
      this.#lock = null;
    }
  }

  async #take(): Promise<void> {
    if (this.#lock && !this.#lock.released) return;
    const lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
    // The app can stop wanting the lock while the browser is still granting it.
    if (this.#isWanted) this.#lock = lock;
    else void lock?.release();
  }
}
