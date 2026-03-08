import { describe, expect, test } from "vitest";
import { ClockAnomalyDetector } from "../src/core/clockMonitor";

describe("ClockAnomalyDetector", () => {
  test("detects forward jump greater than threshold", () => {
    const detector = new ClockAnomalyDetector(60 * 60 * 1000);
    detector.check(new Date("2026-03-07T10:00:00Z"));

    const anomaly = detector.check(new Date("2026-03-07T11:30:00Z"));
    expect(anomaly?.direction).toBe("forward");
  });

  test("detects backward jump greater than threshold", () => {
    const detector = new ClockAnomalyDetector(60 * 60 * 1000);
    detector.check(new Date("2026-03-07T10:00:00Z"));

    const anomaly = detector.check(new Date("2026-03-07T08:00:00Z"));
    expect(anomaly?.direction).toBe("backward");
  });
});
