"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const store_1 = require("../src/core/store");
(0, vitest_1.describe)("task store", () => {
    (0, vitest_1.test)("soft delete puts task into deleted status with deletedAt", () => {
        const store = new store_1.TaskStore();
        const task = store.createTask({ title: "A" });
        store.softDelete(task.id);
        const deleted = store.getTask(task.id);
        (0, vitest_1.expect)(deleted?.status).toBe("deleted");
        (0, vitest_1.expect)(deleted?.deletedAt).not.toBeNull();
    });
    (0, vitest_1.test)("undo restores last destructive action", () => {
        const store = new store_1.TaskStore();
        const task = store.createTask({ title: "A" });
        store.softDelete(task.id);
        store.undo();
        const restored = store.getTask(task.id);
        (0, vitest_1.expect)(restored?.status).toBe("active");
        (0, vitest_1.expect)(restored?.deletedAt).toBeNull();
    });
});
