import { describe, expect, test } from "vitest";
import { exportTasksToCsv, importTasksFromJson } from "../src/core/importExport";

describe("import/export", () => {
  test("exports tasks to CSV with required columns", () => {
    const csv = exportTasksToCsv([
      {
        id: "task_1",
        title: "電話",
        status: "active",
        dueAt: "2026-03-07T07:00:00Z",
        priority: "high"
      }
    ]);

    expect(csv).toContain("id,title,status,dueAt,priority");
    expect(csv).toContain("task_1");
  });

  test("imports JSON and returns success/failed counts", () => {
    const result = importTasksFromJson('[{"id":"task_1","title":"A"},{"bad":1}]');

    expect(result.successCount).toBe(1);
    expect(result.failedCount).toBe(1);
  });
});
