export type TaskStatus = "active" | "completed" | "archived" | "overdue" | "paused" | "deleted";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskColor = "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "gray";

export interface CardLayout {
  collapsed: boolean;
  displayMode: "minimal" | "standard" | "expanded" | "countdown";
  opacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  zOrder: number;
  locked: boolean;
  clickThrough: boolean;
  monitor: number;
}

export interface RelativeReminder {
  before: number;
  unit: "seconds";
  label: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskLink {
  type: "url" | "file";
  value: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  tags: string[];
  project: string;
  priority: TaskPriority;
  color: TaskColor;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  dueAt: string | null;
  reminderAt: string[];
  relativeReminders: RelativeReminder[];
  recurrenceRule: string | null;
  pinned: boolean;
  desktopVisible: boolean;
  cardLayout: CardLayout;
  sortOrder: number;
  checklist: ChecklistItem[];
  links: TaskLink[];
  sensitiveFlag: boolean;
  estimatedMinutes: number | null;
  snoozedUntil: string | null;
  snoozeCount: number;
  lastTriggeredAt: string | null;
  schemaVersion: number;
}

export interface ReminderEvent {
  taskId: string;
  triggerAt: string;
  title: string;
}
