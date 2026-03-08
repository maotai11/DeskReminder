import * as fs from "node:fs";
import * as path from "node:path";

export interface WatchdogEvent {
  ts?: string;
  event?: string;
  reason?: string;
  detail?: string;
  [key: string]: unknown;
}

export function readWatchdogEvents(logFile: string, max = 200): WatchdogEvent[] {
  if (!fs.existsSync(logFile)) return [];
  const lines = fs.readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean);

  const events: WatchdogEvent[] = [];
  for (const line of lines.slice(-max)) {
    try {
      const item = JSON.parse(line) as WatchdogEvent;
      events.push(item);
    } catch {
      // skip broken line
    }
  }

  return events;
}

export function listCrashDumps(crashDir: string): string[] {
  if (!fs.existsSync(crashDir)) return [];
  const files = fs.readdirSync(crashDir).filter((f) => f.toLowerCase().endsWith(".dmp"));
  return files.map((f) => path.join(crashDir, f));
}
