import { describe, expect, test } from "vitest";
import { TaskStore } from "../src/core/store";

describe("task store", () => {
  test("soft delete puts task into deleted status with deletedAt", () => {
    const store = new TaskStore();
    const task = store.createTask({ title: "A" });

    store.softDelete(task.id);
    const deleted = store.getTask(task.id);

    expect(deleted?.status).toBe("deleted");
    expect(deleted?.deletedAt).not.toBeNull();
  });

  test("undo restores last destructive action", () => {
    const store = new TaskStore();
    const task = store.createTask({ title: "A" });
    store.softDelete(task.id);

    store.undo();
    const restored = store.getTask(task.id);

    expect(restored?.status).toBe("active");
    expect(restored?.deletedAt).toBeNull();
  });
});
