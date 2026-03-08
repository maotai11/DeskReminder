import { describe, expect, test } from "vitest";
import { ReminderScheduler } from "../src/core/scheduler";
import { Task } from "../src/shared/types";

function mkTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task_1",
    title: "T1",
    description: "",
    tags: [],
    project: "",
    priority: "high",
    color: "orange",
    status: "active",
    createdAt: "2026-03-07T00:00:00Z",
    updatedAt: "2026-03-07T00:00:00Z",
    completedAt: null,
    archivedAt: null,
    deletedAt: null,
    dueAt: "2026-03-07T07:00:00Z",
    reminderAt: ["2026-03-07T07:00:00Z"],
    relativeReminders: [],
    recurrenceRule: null,
    pinned: false,
    desktopVisible: true,
    cardLayout: {
      collapsed: false,
      displayMode: "standard",
      opacity: 0.92,
      x: 0,
      y: 0,
      width: 280,
      height: 180,
      zOrder: 1,
      locked: false,
      clickThrough: false,
      monitor: 0
    },
    sortOrder: 0,
    checklist: [],
    links: [],
    sensitiveFlag: false,
    estimatedMinutes: null,
    snoozedUntil: null,
    snoozeCount: 0,
    lastTriggeredAt: null,
    schemaVersion: 1,
    ...overrides
  };
}

describe("ReminderScheduler", () => {
  test("defers due reminders during DND and flushes after DND", () => {
    const scheduler = new ReminderScheduler({
      queueIntervalMs: 1000,
      escalationMinutes: 5,
      maxEscalations: 3,
      missedSummaryThreshold: 3,
      dndStart: "22:00",
      dndEnd: "08:00"
    });

    const tasks = [mkTask({ reminderAt: ["2026-03-07T23:00:00Z"] })];
    const inDnd = scheduler.advance(new Date("2026-03-07T23:05:00Z"), tasks);
    expect(inDnd).toHaveLength(0);

    const outDnd = scheduler.advance(new Date("2026-03-08T08:01:00Z"), tasks);
    expect(outDnd).toHaveLength(1);
    expect(outDnd[0].reason).toBe("missed");
  });

  test("aggregates missed reminders when count exceeds threshold", () => {
    const scheduler = new ReminderScheduler({
      queueIntervalMs: 0,
      escalationMinutes: 5,
      maxEscalations: 3,
      missedSummaryThreshold: 3
    });

    const tasks = [
      mkTask({ id: "a", title: "A", reminderAt: ["2026-03-07T06:00:00Z"] }),
      mkTask({ id: "b", title: "B", reminderAt: ["2026-03-07T06:01:00Z"] }),
      mkTask({ id: "c", title: "C", reminderAt: ["2026-03-07T06:02:00Z"] }),
      mkTask({ id: "d", title: "D", reminderAt: ["2026-03-07T06:03:00Z"] })
    ];

    const bootstrap = scheduler.bootstrapMissed(new Date("2026-03-07T07:00:00Z"), tasks);
    expect(bootstrap).toHaveLength(1);
    expect(bootstrap[0].kind).toBe("summary");
    expect(bootstrap[0].count).toBe(4);
  });

  test("emits escalation notification after interval when not acknowledged", () => {
    const scheduler = new ReminderScheduler({
      queueIntervalMs: 0,
      escalationMinutes: 5,
      maxEscalations: 2,
      missedSummaryThreshold: 3
    });

    const tasks = [mkTask({ reminderAt: ["2026-03-07T07:00:00Z"] })];
    const first = scheduler.advance(new Date("2026-03-07T07:00:00Z"), tasks);
    expect(first[0].reason).toBe("due");

    const second = scheduler.advance(new Date("2026-03-07T07:05:01Z"), tasks);
    expect(second[0].reason).toBe("escalation");
  });

  test("queue emits one notification per interval", () => {
    const scheduler = new ReminderScheduler({
      queueIntervalMs: 3000,
      escalationMinutes: 5,
      maxEscalations: 2,
      missedSummaryThreshold: 3
    });

    const tasks = [
      mkTask({ id: "a", title: "A", reminderAt: ["2026-03-07T07:00:00Z"] }),
      mkTask({ id: "b", title: "B", reminderAt: ["2026-03-07T07:00:00Z"] })
    ];

    const t0 = scheduler.advance(new Date("2026-03-07T07:00:00Z"), tasks);
    expect(t0).toHaveLength(1);

    const t1 = scheduler.advance(new Date("2026-03-07T07:00:01Z"), tasks);
    expect(t1).toHaveLength(0);

    const t2 = scheduler.advance(new Date("2026-03-07T07:00:04Z"), tasks);
    expect(t2).toHaveLength(1);
  });
});
