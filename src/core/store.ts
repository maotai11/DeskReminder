import { Task, ChecklistItem } from "../shared/types";

interface TaskCreateInput {
  title: string;
  dueAt?: string | null;
}

interface Snapshot {
  tasks: Task[];
}

const MAX_UNDO = 20;

function cloneTasks(tasks: Task[]): Task[] {
  return JSON.parse(JSON.stringify(tasks));
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(): string {
  return `task_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function defaultCardLayout() {
  return {
    collapsed: false,
    displayMode: "standard" as const,
    opacity: 0.92,
    x: 100,
    y: 100,
    width: 280,
    height: 180,
    zOrder: 1,
    locked: false,
    clickThrough: false,
    monitor: 0
  };
}

export class TaskStore {
  private tasks: Task[] = [];
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];

  private pushHistory(): void {
    this.undoStack.push({ tasks: cloneTasks(this.tasks) });
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  createTask(input: TaskCreateInput): Task {
    this.pushHistory();
    const now = nowIso();
    const task: Task = {
      id: makeId(),
      title: input.title,
      description: "",
      tags: [],
      project: "",
      priority: "medium",
      color: "blue",
      status: "active",
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      archivedAt: null,
      deletedAt: null,
      dueAt: input.dueAt ?? null,
      reminderAt: [],
      relativeReminders: [],
      recurrenceRule: null,
      pinned: false,
      desktopVisible: true,
      cardLayout: defaultCardLayout(),
      sortOrder: this.tasks.length,
      checklist: [],
      links: [],
      sensitiveFlag: false,
      estimatedMinutes: null,
      snoozedUntil: null,
      snoozeCount: 0,
      lastTriggeredAt: null,
      schemaVersion: 1
    };

    this.tasks.push(task);
    return task;
  }

  replaceAll(tasks: Task[]): void {
    this.tasks = cloneTasks(tasks);
    this.undoStack = [];
    this.redoStack = [];
  }

  getTask(taskId: string): Task | undefined {
    return this.tasks.find((t) => t.id === taskId);
  }

  listTasks(): Task[] {
    return cloneTasks([...this.tasks].sort((a, b) => a.sortOrder - b.sortOrder));
  }

  softDelete(taskId: string): void {
    const task = this.getTask(taskId);
    if (!task) return;
    this.pushHistory();

    task.status = "deleted";
    task.deletedAt = nowIso();
    task.updatedAt = task.deletedAt;
  }

  completeTask(taskId: string): void {
    const task = this.getTask(taskId);
    if (!task) return;
    this.pushHistory();

    const now = nowIso();
    task.status = "completed";
    task.completedAt = now;
    task.updatedAt = now;
  }

  snoozeTask(taskId: string, minutes: number): void {
    const task = this.getTask(taskId);
    if (!task) return;
    this.pushHistory();

    const now = Date.now();
    const until = new Date(now + minutes * 60_000).toISOString();
    task.snoozedUntil = until;
    task.snoozeCount += 1;
    task.updatedAt = nowIso();
    task.reminderAt.push(until);
  }

  updateTask(taskId: string, patch: { title?: string; description?: string; reminderAt?: string[]; checklist?: ChecklistItem[]; status?: string; priority?: string }): void {
    const task = this.getTask(taskId);
    if (!task) return;
    this.pushHistory();

    if (patch.title !== undefined) task.title = patch.title;
    if (patch.description !== undefined) task.description = patch.description;
    if (patch.reminderAt !== undefined) task.reminderAt = patch.reminderAt;
    if (patch.checklist !== undefined) task.checklist = patch.checklist;
    if (patch.status !== undefined) task.status = patch.status as Task["status"];
    if (patch.priority !== undefined) task.priority = patch.priority as Task["priority"];
    task.updatedAt = nowIso();
  }

  reorderTask(taskId: string, direction: "up" | "down"): void {
    const idx = this.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= this.tasks.length) return;
    this.pushHistory();
    [this.tasks[idx], this.tasks[swapIdx]] = [this.tasks[swapIdx], this.tasks[idx]];
    const now = nowIso();
    this.tasks[idx].sortOrder = idx;
    this.tasks[idx].updatedAt = now;
    this.tasks[swapIdx].sortOrder = swapIdx;
    this.tasks[swapIdx].updatedAt = now;
  }

  markReminderTriggered(taskId: string, triggerAt: string): void {
    const task = this.getTask(taskId);
    if (!task) return;

    task.lastTriggeredAt = triggerAt;
    task.updatedAt = nowIso();
  }

  undo(): boolean {
    const snapshot = this.undoStack.pop();
    if (!snapshot) return false;

    this.redoStack.push({ tasks: cloneTasks(this.tasks) });
    this.tasks = cloneTasks(snapshot.tasks);
    return true;
  }

  redo(): boolean {
    const snapshot = this.redoStack.pop();
    if (!snapshot) return false;

    this.undoStack.push({ tasks: cloneTasks(this.tasks) });
    this.tasks = cloneTasks(snapshot.tasks);
    return true;
  }
}
