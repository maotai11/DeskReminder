import { describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { listCrashDumps, readWatchdogEvents } from "../src/core/watchdogEvents";

describe("watchdogEvents", () => {
  test("reads valid jsonl events", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wd-events-"));
    const file = path.join(dir, "watchdog.log");
    fs.writeFileSync(file, '{"event":"crash","reason":"x"}\nnot-json\n{"event":"resume"}\n', "utf8");

    const events = readWatchdogEvents(file);
    expect(events).toHaveLength(2);
    expect(events[0].event).toBe("crash");
  });

  test("lists crash dumps", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wd-dumps-"));
    fs.writeFileSync(path.join(dir, "a.dmp"), "x", "utf8");
    fs.writeFileSync(path.join(dir, "b.txt"), "x", "utf8");

    const dumps = listCrashDumps(dir);
    expect(dumps).toHaveLength(1);
    expect(dumps[0]).toContain("a.dmp");
  });
});
