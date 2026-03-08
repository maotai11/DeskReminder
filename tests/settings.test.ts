import { describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { DEFAULT_APP_SETTINGS, JsonSettingsPersistence } from "../src/core/settings";

describe("JsonSettingsPersistence", () => {
  test("loads defaults when file missing and persists updates", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deskreminder-settings-"));
    const file = path.join(dir, "settings.json");
    const persistence = new JsonSettingsPersistence(file);

    const initial = await persistence.load();
    expect(initial.dndStart).toBe(DEFAULT_APP_SETTINGS.dndStart);

    const updated = { ...initial, dndStart: "21:30", dndEnd: "07:30", escalationMinutes: 3 };
    await persistence.save(updated);

    const reloaded = await persistence.load();
    expect(reloaded.dndStart).toBe("21:30");
    expect(reloaded.dndEnd).toBe("07:30");
    expect(reloaded.escalationMinutes).toBe(3);
  });
});
