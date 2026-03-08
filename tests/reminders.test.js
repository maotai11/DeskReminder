"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const reminders_1 = require("../src/core/reminders");
const mkTask = (overrides = {}) => ({
    id: "task_1",
    title: "demo",
    description: "",
    tags: [],
    project: "",
    priority: "medium",
    color: "blue",
    status: "active",
    createdAt: "2026-03-07T02:00:00Z",
    updatedAt: "2026-03-07T02:00:00Z",
    completedAt: null,
    archivedAt: null,
    deletedAt: null,
    dueAt: "2026-03-07T07:00:00Z",
    reminderAt: ["2026-03-07T07:00:00Z"],
    relativeReminders: [{ before: 600, unit: "seconds", label: "10m" }],
    recurrenceRule: null,
    pinned: false,
    desktopVisible: true,
    cardLayout: {
        collapsed: false,
        displayMode: "standard",
        opacity: 0.92,
        x: 100,
        y: 100,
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
    estimatedMinutes: 15,
    snoozedUntil: null,
    snoozeCount: 0,
    lastTriggeredAt: null,
    schemaVersion: 1,
    ...overrides
});
(0, vitest_1.describe)("reminders", () => {
    (0, vitest_1.test)("builds absolute reminders from absolute + relative definitions", () => {
        const task = mkTask();
        const moments = (0, reminders_1.buildAbsoluteReminderMoments)(task);
        (0, vitest_1.expect)(moments).toEqual([
            "2026-03-07T06:50:00.000Z",
            "2026-03-07T07:00:00.000Z"
        ]);
    });
    (0, vitest_1.test)("finds missed reminder events not yet triggered", () => {
        const task = mkTask({
            reminderAt: ["2026-03-07T06:40:00Z", "2026-03-07T06:50:00Z"],
            lastTriggeredAt: "2026-03-07T06:45:00Z"
        });
        const missed = (0, reminders_1.findMissedReminderEvents)([task], new Date("2026-03-07T07:00:00Z"));
        (0, vitest_1.expect)(missed).toHaveLength(1);
        (0, vitest_1.expect)(missed[0].triggerAt).toBe("2026-03-07T06:50:00.000Z");
    });
});
