import { describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { JsonTaskPersistence } from "../src/core/persistence";
import { TaskStore } from "../src/core/store";

describe("JsonTaskPersistence", () => {
  test("saves and reloads tasks from disk", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deskreminder-"));
    const file = path.join(dir, "tasks.json");
    const persistence = new JsonTaskPersistence(file);

    const store = new TaskStore();
    const task = store.createTask({ title: "Persisted" });
    await persistence.save(store.listTasks());

    const loaded = await persistence.load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(task.id);
    expect(loaded[0].title).toBe("Persisted");
  });
});
