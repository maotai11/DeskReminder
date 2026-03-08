export {};

type ChecklistItem = { id: string; text: string; done: boolean };

type RendererTask = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueAt: string | null;
  reminderAt: string[];
  checklist: ChecklistItem[];
};

type ReminderNotice = {
  kind: "task" | "summary";
  reason: "due" | "missed" | "escalation";
  taskId?: string;
  title: string;
  triggerAt: string;
  count?: number;
};

type AppSettings = {
  dndStart: string;
  dndEnd: string;
  queueIntervalMs: number;
  escalationMinutes: number;
  maxEscalations: number;
  missedSummaryThreshold: number;
};

type WatchdogStatus = {
  events: Array<Record<string, unknown>>;
  dumps: string[];
};

declare global {
  interface Window {
    deskReminder: {
      listTasks: () => Promise<RendererTask[]>;
      createTask: (title: string) => Promise<{ error?: string }>;
      updateTask: (taskId: string, patch: { title?: string; description?: string; reminderAt?: string[]; checklist?: ChecklistItem[] }) => Promise<{ ok?: true; error?: string }>;
      reorderTask: (taskId: string, direction: string) => Promise<{ ok?: true; error?: string }>;
      softDelete: (taskId: string) => Promise<{ error?: string }>;
      completeTask: (taskId: string) => Promise<{ error?: string }>;
      snoozeTask: (taskId: string, minutes: number) => Promise<{ error?: string }>;
      undo: () => Promise<RendererTask[]>;
      redo: () => Promise<RendererTask[]>;
      getSettings: () => Promise<AppSettings>;
      updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings | { error?: string }>;
      exportCsv: () => Promise<string>;
      importJson: (content: string) => Promise<{ imported: number; failed: number; errors: string[]; error?: string }>;
      getWatchdogStatus: () => Promise<WatchdogStatus>;
      onTasksChanged: (handler: (tasks: RendererTask[]) => void) => void;
      onReminderFired: (handler: (item: ReminderNotice) => void) => void;
      onSettingsChanged: (handler: (settings: AppSettings) => void) => void;
    };
  }
}
