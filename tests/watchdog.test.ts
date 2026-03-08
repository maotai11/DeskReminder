import { describe, expect, test } from "vitest";
import { CrashWatchdog } from "../src/core/watchdog";

describe("CrashWatchdog", () => {
  test("triggers relaunch once per crash sequence", () => {
    const watchdog = new CrashWatchdog();

    expect(watchdog.requestRelaunch("uncaughtException")).toBe(true);
    expect(watchdog.requestRelaunch("unhandledRejection")).toBe(false);
  });
});
