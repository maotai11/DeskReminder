"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const importExport_1 = require("../src/core/importExport");
(0, vitest_1.describe)("import/export", () => {
    (0, vitest_1.test)("exports tasks to CSV with required columns", () => {
        const csv = (0, importExport_1.exportTasksToCsv)([
            {
                id: "task_1",
                title: "電話",
                status: "active",
                dueAt: "2026-03-07T07:00:00Z",
                priority: "high"
            }
        ]);
        (0, vitest_1.expect)(csv).toContain("id,title,status,dueAt,priority");
        (0, vitest_1.expect)(csv).toContain("task_1");
    });
    (0, vitest_1.test)("imports JSON and returns success/failed counts", () => {
        const result = (0, importExport_1.importTasksFromJson)('[{"id":"task_1","title":"A"},{"bad":1}]');
        (0, vitest_1.expect)(result.successCount).toBe(1);
        (0, vitest_1.expect)(result.failedCount).toBe(1);
    });
});
