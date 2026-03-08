import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface AppSettings {
  dndStart: string;
  dndEnd: string;
  queueIntervalMs: number;
  escalationMinutes: number;
  maxEscalations: number;
  missedSummaryThreshold: number;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  dndStart: "22:00",
  dndEnd: "08:00",
  queueIntervalMs: 3000,
  escalationMinutes: 5,
  maxEscalations: 3,
  missedSummaryThreshold: 3
};

export class JsonSettingsPersistence {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  async load(): Promise<AppSettings> {
    try {
      const content = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(content) as Partial<AppSettings>;
      return { ...DEFAULT_APP_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  async save(settings: AppSettings): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = this.filePath + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(settings, null, 2), "utf8");
    await fs.rename(tmp, this.filePath);
  }
}
