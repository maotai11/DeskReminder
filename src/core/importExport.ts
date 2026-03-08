import { ChecklistItem, TaskPriority, TaskStatus } from "../shared/types";

interface MinimalTask {
  id: string;
  title: string;
  status: TaskStatus;
  dueAt: string | null;
  priority: TaskPriority;
  reminderAt: string[];
  checklist: ChecklistItem[];
}

export interface ImportSummary {
  successCount: number;
  failedCount: number;
  skippedCount: number;
  tasks: MinimalTask[];
  errors: string[];
}

function csvEscape(value: string): string {
  if (value.includes(",") || value.includes("\"") || value.includes("\n")) {
    return `"${value.replace(/\"/g, '""')}"`;
  }
  return value;
}

export function exportTasksToCsv(tasks: Array<Partial<MinimalTask> & { reminderAt?: string[] }>): string {
  const header = "id,title,status,dueAt,priority,reminderAt";
  const lines = tasks.map((t) => {
    const row = [
      t.id ?? "",
      t.title ?? "",
      t.status ?? "active",
      t.dueAt ?? "",
      t.priority ?? "medium",
      (t.reminderAt ?? []).join("|")
    ];

    return row.map((x) => csvEscape(String(x))).join(",");
  });

  return [header, ...lines].join("\n");
}

export function importTasksFromJson(content: string): ImportSummary {
  const summary: ImportSummary = {
    successCount: 0,
    failedCount: 0,
    skippedCount: 0,
    tasks: [],
    errors: []
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    summary.failedCount = 1;
    summary.errors.push(`JSON 解析失敗：${(error as Error).message}`);
    return summary;
  }

  if (!Array.isArray(parsed)) {
    summary.failedCount = 1;
    summary.errors.push("JSON 格式錯誤：根層必須為陣列");
    return summary;
  }

  parsed.forEach((item, index) => {
    if (typeof item !== "object" || item === null) {
      summary.failedCount += 1;
      summary.errors.push(`第 ${index + 1} 筆：不是物件`);
      return;
    }

    const maybe = item as Record<string, unknown>;
    if (typeof maybe.id !== "string" || typeof maybe.title !== "string") {
      summary.failedCount += 1;
      summary.errors.push(`第 ${index + 1} 筆：缺少必要欄位 id 或 title`);
      return;
    }

    summary.successCount += 1;
    summary.tasks.push({
      id: maybe.id,
      title: maybe.title,
      status: (maybe.status as TaskStatus) ?? "active",
      dueAt: (maybe.dueAt as string) ?? null,
      priority: (maybe.priority as TaskPriority) ?? "medium",
      reminderAt: Array.isArray(maybe.reminderAt) ? (maybe.reminderAt as string[]) : [],
      checklist: Array.isArray(maybe.checklist) ? (maybe.checklist as ChecklistItem[]) : []
    });
  });

  return summary;
}
