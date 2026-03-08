export type ClockJumpDirection = "forward" | "backward";

export interface ClockAnomaly {
  direction: ClockJumpDirection;
  deltaMs: number;
  previousIso: string;
  currentIso: string;
}

export class ClockAnomalyDetector {
  private lastMs: number | null = null;
  private readonly thresholdMs: number;

  constructor(thresholdMs = 60 * 60 * 1000) {
    this.thresholdMs = thresholdMs;
  }

  check(now: Date): ClockAnomaly | null {
    const nowMs = now.getTime();
    if (this.lastMs === null) {
      this.lastMs = nowMs;
      return null;
    }

    const delta = nowMs - this.lastMs;
    const abs = Math.abs(delta);
    const previous = new Date(this.lastMs).toISOString();
    this.lastMs = nowMs;

    if (abs <= this.thresholdMs) {
      return null;
    }

    return {
      direction: delta > 0 ? "forward" : "backward",
      deltaMs: abs,
      previousIso: previous,
      currentIso: now.toISOString()
    };
  }
}
