import { ReminderEvent, Task } from "../shared/types";

export function buildAbsoluteReminderMoments(task: Task): string[] {
  const moments = new Set<string>();

  for (const t of task.reminderAt) {
    const d = new Date(t);
    if (!Number.isNaN(d.getTime())) {
      moments.add(d.toISOString());
    }
  }

  if (task.dueAt) {
    const due = new Date(task.dueAt);
    if (!Number.isNaN(due.getTime())) {
      for (const rel of task.relativeReminders) {
        const ms = rel.before * 1000;
        const t = new Date(due.getTime() - ms);
        moments.add(t.toISOString());
      }
    }
  }

  return [...moments].sort((a, b) => a.localeCompare(b));
}

export function findMissedReminderEvents(tasks: Task[], now: Date): ReminderEvent[] {
  const nowMs = now.getTime();
  const events: ReminderEvent[] = [];

  for (const task of tasks) {
    if (task.status === "deleted" || task.status === "archived" || task.status === "completed") {
      continue;
    }

    const lastTriggeredMs = task.lastTriggeredAt ? new Date(task.lastTriggeredAt).getTime() : 0;
    for (const moment of buildAbsoluteReminderMoments(task)) {
      const atMs = new Date(moment).getTime();
      if (atMs <= nowMs && atMs > lastTriggeredMs) {
        events.push({ taskId: task.id, triggerAt: moment, title: task.title });
      }
    }
  }

  return events.sort((a, b) => a.triggerAt.localeCompare(b.triggerAt));
}
