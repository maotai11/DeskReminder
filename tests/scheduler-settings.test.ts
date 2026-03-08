import { describe, expect, test } from "vitest";
import { ReminderScheduler } from "../src/core/scheduler";

describe("ReminderScheduler settings", () => {
  test("updates config at runtime", () => {
    const scheduler = new ReminderScheduler({
      queueIntervalMs: 3000,
      escalationMinutes: 5,
      maxEscalations: 3,
      missedSummaryThreshold: 3,
      dndStart: "22:00",
      dndEnd: "08:00"
    });

    scheduler.updateConfig({ escalationMinutes: 2, dndStart: "23:00" });
    const cfg = scheduler.getConfig();

    expect(cfg.escalationMinutes).toBe(2);
    expect(cfg.dndStart).toBe("23:00");
    expect(cfg.dndEnd).toBe("08:00");
  });
});
