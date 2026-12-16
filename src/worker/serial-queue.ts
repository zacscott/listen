/** Runs async tasks one at a time, in the order they were added. */
export class SerialQueue {
  #tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => T | Promise<T>): Promise<T> {
    const result = this.#tail.then(task);
    // A failed task must not stop the tasks after it. The caller still receives the failure.
    this.#tail = result.catch(() => undefined);
    return result;
  }

  /** Resolves when every task added so far has finished. */
  async idle(): Promise<void> {
    await this.#tail;
  }
}
