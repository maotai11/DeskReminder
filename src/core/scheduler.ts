import { buildAbsoluteReminderMoments, findMissedReminderEvents } from "./reminders";
import { Task } from "../shared/types";

export interface SchedulerConfig {
  queueIntervalMs: number;
  escalationMinutes: number;
  maxEscalations: number;
  missedSummaryThreshold: number;
  dndStart?: string;
  dndEnd?: string;
}

export type ReminderReason = "due" | "missed" | "escalation";

export interface ReminderNotification {
  kind: "task" | "summary";
  reason: ReminderReason;
  taskId?: string;
  title: string;
  triggerAt: string;
  count?: number;
}

interface EscalationState {
  count: number;
  nextAtMs: number;
}

function parseHm(hm: string): { h: number; m: number } {
  const [h, m] = hm.split(":").map((x) => Number(x));
  return { h, m };
}

function isInDnd(now: Date, start?: string, end?: string): boolean {
  if (!start || !end) return false;

  const s = parseHm(start);
  const e = parseHm(end);
  const nowM = now.getHours() * 60 + now.getMinutes();
  const sM = s.h * 60 + s.m;
  const eM = e.h * 60 + e.m;

  if (sM === eM) return false;
  if (sM < eM) return nowM >= sM && nowM < eM;
  return nowM >= sM || nowM < eM;
}

export class ReminderScheduler {
  private config: SchedulerConfig;
  private readonly seen = new Set<string>();
  private readonly queue: ReminderNotification[] = [];
  private readonly pendingDnd: ReminderNotification[] = [];
  private readonly escalation = new Map<string, EscalationState>();
  private lastEmittedAtMs = 0;
  private wasInDnd = false;

  constructor(config: SchedulerConfig) {
    this.config = { ...config };
  }

  getConfig(): SchedulerConfig {
    return { ...this.config };
  }

  updateConfig(partial: Partial<SchedulerConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  private key(taskId: string, at: string): string {
    return `${taskId}|${at}`;
  }

  private enqueue(items: ReminderNotification[]): void {
    for (const item of items) {
      this.queue.push(item);
    }
  }

  private flushPendingAsMissed(now: Date): void {
    if (this.pendingDnd.length === 0) return;

    const missed = this.pendingDnd.map((x) => ({ ...x, reason: "missed" as const, triggerAt: now.toISOString() }));
    this.pendingDnd.length = 0;

    if (missed.length > this.config.missedSummaryThreshold) {
      this.enqueue([
        {
          kind: "summary",
          reason: "missed",
          title: `你有 ${missed.length} 筆漏接提醒`,
          triggerAt: now.toISOString(),
          count: missed.length
        }
      ]);
      return;
    }

    this.enqueue(missed);
  }

  bootstrapMissed(now: Date, tasks: Task[]): ReminderNotification[] {
    const missed = findMissedReminderEvents(tasks, now).map((x) => {
      this.seen.add(this.key(x.taskId, x.triggerAt));
      return {
        kind: "task" as const,
        reason: "missed" as const,
        taskId: x.taskId,
        title: x.title,
        triggerAt: x.triggerAt
      };
    });

    if (missed.length === 0) return [];
    if (missed.length > this.config.missedSummaryThreshold) {
      return [
        {
          kind: "summary",
          reason: "missed",
          title: `你有 ${missed.length} 筆漏接提醒`,
          triggerAt: now.toISOString(),
          count: missed.length
        }
      ];
    }

    return missed;
  }

  acknowledge(taskId: string): void {
    this.escalation.delete(taskId);
  }

  advance(now: Date, tasks: Task[]): ReminderNotification[] {
    const inDnd = isInDnd(now, this.config.dndStart, this.config.dndEnd);
    if (this.wasInDnd && !inDnd) {
      this.flushPendingAsMissed(now);
    }
    this.wasInDnd = inDnd;

    for (const task of tasks) {
      if (task.status !== "active") continue;
      for (const at of buildAbsoluteReminderMoments(task)) {
        const atMs = new Date(at).getTime();
        if (Number.isNaN(atMs) || atMs > now.getTime()) continue;

        const key = this.key(task.id, at);
        if (this.seen.has(key)) continue;

        this.seen.add(key);
        const item: ReminderNotification = {
          kind: "task",
          reason: "due",
          taskId: task.id,
          title: task.title,
          triggerAt: at
        };

        if (inDnd) {
          this.pendingDnd.push(item);
        } else {
          this.queue.push(item);
        }
      }
    }

    for (const [taskId, state] of this.escalation.entries()) {
      if (state.count >= this.config.maxEscalations) continue;
      if (now.getTime() < state.nextAtMs) continue;

      const task = tasks.find((x) => x.id === taskId && x.status === "active");
      if (!task) {
        this.escalation.delete(taskId);
        continue;
      }

      state.count += 1;
      state.nextAtMs = now.getTime() + this.config.escalationMinutes * 60_000;
      this.queue.push({
        kind: "task",
        reason: "escalation",
        taskId,
        title: task.title,
        triggerAt: now.toISOString()
      });
    }

    if (this.queue.length === 0) return [];
    if (this.config.queueIntervalMs > 0 && now.getTime() - this.lastEmittedAtMs < this.config.queueIntervalMs) {
      return [];
    }

    const out = this.queue.shift();
    if (!out) return [];

    this.lastEmittedAtMs = now.getTime();
    if (out.kind === "task" && out.taskId) {
      const task = tasks.find((x) => x.id === out.taskId);
      if (task?.status === "active") {
        this.escalation.set(out.taskId, {
          count: 0,
          nextAtMs: now.getTime() + this.config.escalationMinutes * 60_000
        });
      }
    }

    return [out];
  }
}
