const FRAME_MS = 1000 / 60;

/**
 * Virtual time for code driven by timers and animation frames: nothing runs until the test advances the clock,
 * so a simulation is deterministic and an animation that never ends shows up as frames still pending.
 */
export class FakeFrameClock {
  now = 0;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; run: () => void }>();
  private readonly frames = new Map<number, (time: number) => void>();

  setTimeout = (run: () => void, delayMs = 0) => {
    const id = this.nextId++;
    this.timers.set(id, { at: this.now + delayMs, run });
    return id;
  };

  clearTimeout = (id: number | undefined) => {
    if (id !== undefined) this.timers.delete(id);
  };

  requestAnimationFrame = (run: (time: number) => void) => {
    const id = this.nextId++;
    this.frames.set(id, run);
    return id;
  };

  cancelAnimationFrame = (id: number) => {
    this.frames.delete(id);
  };

  get hasPendingFrame() {
    return this.frames.size > 0;
  }

  get hasPendingTimer() {
    return this.timers.size > 0;
  }

  /** Runs frame by frame: due timers first, then the frames requested before this one. */
  advance(durationMs: number) {
    const end = this.now + durationMs;
    while (this.now < end) {
      this.now = Math.min(end, this.now + FRAME_MS);
      for (const [id, timer] of [...this.timers].sort(([, a], [, b]) => a.at - b.at)) {
        if (timer.at > this.now || !this.timers.has(id)) continue;
        this.timers.delete(id);
        timer.run();
      }
      const due = [...this.frames];
      this.frames.clear();
      for (const [, run] of due) run(this.now);
    }
  }

  /** Installs this clock as the page's timers, frames and `performance.now`. */
  install() {
    const globals = globalThis as Record<string, unknown>;
    globals.window = { setTimeout: this.setTimeout, clearTimeout: this.clearTimeout };
    globals.requestAnimationFrame = this.requestAnimationFrame;
    globals.cancelAnimationFrame = this.cancelAnimationFrame;
    Object.defineProperty(performance, 'now', { value: () => this.now, configurable: true });
  }
}
