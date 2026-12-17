// A cancellable one-shot countdown for the sticker scan. No react-native
// imports, so it runs under Vitest in plain Node.

export interface Countdown {
  /**
   * Starts counting. `onTick` reports each remaining second, then `onDone` runs
   * once. Returns false, and does nothing, while a countdown is already running.
   */
  start(seconds: number, onTick: (remaining: number) => void, onDone: () => void): boolean;
  /** Stops the running countdown; `onDone` will not run. Safe to call when idle. */
  cancel(): void;
  isRunning(): boolean;
}

export function createCountdown(): Countdown {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    start(seconds, onTick, onDone) {
      if (timer !== null) return false;
      const step = (remaining: number) => {
        onTick(remaining);
        timer = setTimeout(() => {
          if (remaining > 1) {
            step(remaining - 1);
            return;
          }
          timer = null;
          onDone();
        }, 1000);
      };
      step(seconds);
      return true;
    },
    cancel() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
    isRunning: () => timer !== null,
  };
}
